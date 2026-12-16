import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../core/code/hooks.js');
await import('../core/code/utils.js');
await import('../core/code/_deprecated.js');
await import('../core/code/comm.js');
await import('../core/code/chat.js');
await import('../core/code/chat_refresh.js');

describe('IITC.chat refresh', () => {
  // at zoom 16 the default delay is REFRESH + ZOOM_LEVEL_ADJ * (18 - 16) seconds
  const DEFAULT_DELAY = (30 + 5 * 2) * 1000;

  // each spec starts an hour later, so the refresh of the spec before is long ago
  let now = Date.now();
  let clock;
  let refresh;
  let isIdle;
  // the resume functions of the pauses a spec takes
  let resumes;
  let mapHandlers;
  let originalMap;
  let originalStatusbar;
  let originalRefreshFunctions;

  before(() => {
    originalMap = window.map;
    window.map = {
      getZoom: () => 16,
      on: (event, handler) => {
        mapHandlers[event] = handler;
      },
    };
    window.ZOOM_LEVEL_ADJ = 5;
    window.MINIMUM_OVERRIDE_REFRESH = 10;
    window.ON_MOVE_REFRESH = 0.4;
    originalStatusbar = IITC.statusbar;
    originalRefreshFunctions = IITC.chat._refreshFunctions;
  });

  after(() => {
    window.map = originalMap;
    delete window.ZOOM_LEVEL_ADJ;
    delete window.MINIMUM_OVERRIDE_REFRESH;
    delete window.ON_MOVE_REFRESH;
    if (originalStatusbar) IITC.statusbar = originalStatusbar;
    else delete IITC.statusbar;
    IITC.chat._refreshFunctions = originalRefreshFunctions;
  });

  beforeEach(() => {
    now += 3600 * 1000;
    clock = sinon.useFakeTimers({ now, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    IITC.statusbar = { map: { update: sinon.spy() } };
    refresh = sinon.spy();
    IITC.chat._refreshFunctions = [refresh];
    mapHandlers = {};
    isIdle = sinon.stub(IITC.idle, 'isIdle').returns(false);
    resumes = [];
  });

  afterEach(() => {
    resumes.forEach((resume) => resume());
    IITC.chat._stopRefresh();
    clock.restore();
    isIdle.restore();
    sinon.restore();
  });

  it('refreshes after the default delay, and again after each refresh', () => {
    IITC.chat.scheduleRefresh();

    clock.tick(DEFAULT_DELAY - 1);
    expect(refresh.called).to.be.false;
    clock.tick(1);
    expect(refresh.calledOnce).to.be.true;
    clock.tick(DEFAULT_DELAY);
    expect(refresh.calledTwice).to.be.true;
  });

  it('refreshes after the delay given, but not sooner than the minimum after the latest refresh', () => {
    IITC.chat.scheduleRefresh(100);
    clock.tick(100);
    expect(refresh.calledOnce).to.be.true;

    IITC.chat.scheduleRefresh(100);
    clock.tick(10 * 1000 - 1);
    expect(refresh.calledOnce).to.be.true;
    clock.tick(1);
    expect(refresh.calledTwice).to.be.true;
  });

  it('keeps only the latest refresh scheduled', () => {
    IITC.chat.scheduleRefresh(100);
    IITC.chat.scheduleRefresh(200);

    clock.tick(199);
    expect(refresh.called).to.be.false;
    clock.tick(1);
    expect(refresh.calledOnce).to.be.true;
  });

  it('skips the refresh functions while idle, and refreshes later', () => {
    isIdle.returns(true);
    IITC.chat.scheduleRefresh(100);
    clock.tick(100);
    expect(refresh.called).to.be.false;

    isIdle.returns(false);
    clock.tick(DEFAULT_DELAY);
    expect(refresh.calledOnce).to.be.true;
  });

  it('keeps the refresh paused until each pause is resumed', () => {
    const resumeFirst = IITC.chat.pauseRefresh();
    const resumeSecond = IITC.chat.pauseRefresh();
    resumes.push(resumeFirst, resumeSecond);
    resumeFirst();
    // the second call of the same resume does not end the other pause
    resumeFirst();
    IITC.chat.scheduleRefresh(100);
    clock.tick(100);
    expect(refresh.called).to.be.false;

    resumeSecond();
    clock.tick(DEFAULT_DELAY);
    expect(refresh.calledOnce).to.be.true;
  });

  it('starts the refresh, and refreshes soon after the map moves or the user is active again', () => {
    const abortRequests = sinon.stub(IITC.comm, '_abortRequests');
    const hooksOn = sinon.stub(IITC.hooks, 'on');
    try {
      IITC.chat._setupRefresh();
    } finally {
      hooksOn.restore();
    }

    clock.tick(399);
    expect(refresh.called).to.be.false;
    clock.tick(1);
    expect(refresh.calledOnce).to.be.true;

    mapHandlers.movestart();
    expect(abortRequests.calledOnce).to.be.true;
    clock.tick(DEFAULT_DELAY);
    expect(refresh.calledOnce).to.be.true;

    mapHandlers.moveend();
    clock.tick(400);
    expect(refresh.calledTwice).to.be.true;

    expect(hooksOn.calledOnceWith('idleResume')).to.be.true;
    clock.tick(10 * 1000);
    hooksOn.firstCall.args[1]();
    clock.tick(400);
    expect(refresh.calledThrice).to.be.true;
  });

  describe('window globals', () => {
    // plugins pause the chat refresh this way
    it('pause while a plugin replaces window.requests._onRefreshFunctions, and resume when it puts them back', () => {
      const saved = window.requests._onRefreshFunctions;
      window.requests._onRefreshFunctions = [];
      IITC.chat.scheduleRefresh(100);
      clock.tick(100);
      expect(refresh.called).to.be.false;

      window.requests._onRefreshFunctions = saved;
      clock.tick(DEFAULT_DELAY);
      expect(refresh.calledOnce).to.be.true;
    });

    it('schedule and stop the refresh through window.startRefreshTimeout', () => {
      const added = sinon.spy();
      window.requests.addRefreshFunction(added);

      window.startRefreshTimeout(100);
      clock.tick(100);
      expect(added.calledOnce).to.be.true;

      window.startRefreshTimeout(-1);
      clock.tick(10 * DEFAULT_DELAY);
      expect(added.calledOnce).to.be.true;
    });
  });
});
