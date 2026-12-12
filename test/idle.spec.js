import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

// idle.js starts its poll timer on load; keep that timer on a clock the specs tick themselves
const clock = sinon.useFakeTimers({ toFake: ['setInterval'] });
await import('../core/code/idle.js');
clock.restore();

// jsdom serves document.hidden from a prototype getter, so shadow it with an own property
const setVisibility = (state) => {
  Object.defineProperty(document, 'hidden', { value: state === 'hidden', configurable: true });
  document.dispatchEvent(new document.defaultView.Event('visibilitychange'));
};

const moveMouse = (x, y) => {
  document.body.dispatchEvent(new document.defaultView.MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
};

describe('IITC.idle', () => {
  before(() => {
    IITC.idle.setup();
  });

  beforeEach(() => {
    IITC.idle.time = 0;
    IITC.idle._timeLimit = window.MAX_IDLE_TIME;
    IITC.idle._onResumeFunctions = [];
  });

  // idle.js replaces the isIdle mock for the whole run, so leave the page awake for the other specs
  afterEach(() => {
    delete document.hidden;
    IITC.idle.time = 0;
    IITC.idle._timeLimit = window.MAX_IDLE_TIME;
    IITC.idle._onResumeFunctions = [];
  });

  describe('visibilitychange', () => {
    it('leaves idle mode once the page is visible again', () => {
      const resume = sinon.spy();
      IITC.idle.addResumeFunction(resume);
      IITC.idle.set();
      expect(IITC.idle.isIdle()).to.be.true;

      setVisibility('visible');

      expect(IITC.idle.isIdle()).to.be.false;
      expect(IITC.idle.time).to.equal(0);
      expect(IITC.idle._timeLimit).to.equal(window.MAX_IDLE_TIME);
      expect(resume.calledOnce).to.be.true;
    });

    it('restores the full idle time limit lowered while the page was hidden', () => {
      IITC.idle._timeLimit = window.REFRESH;
      IITC.idle.time = window.REFRESH;

      setVisibility('visible');

      expect(IITC.idle._timeLimit).to.equal(window.MAX_IDLE_TIME);
    });

    it('keeps the page idle while it is still hidden', () => {
      const resume = sinon.spy();
      IITC.idle.addResumeFunction(resume);
      IITC.idle.set();

      setVisibility('hidden');

      expect(IITC.idle.isIdle()).to.be.true;
      expect(resume.called).to.be.false;
    });

    it('does not run the resume functions when the page was never idle', () => {
      const resume = sinon.spy();
      IITC.idle.addResumeFunction(resume);

      setVisibility('visible');

      expect(resume.called).to.be.false;
    });
  });

  describe('polling', () => {
    it('enters idle mode once the user has been inactive for MAX_IDLE_TIME', () => {
      // jsdom reports a page as hidden unless told otherwise
      setVisibility('visible');

      clock.tick((window.MAX_IDLE_TIME - 10) * 1000);
      expect(IITC.idle.isIdle()).to.be.false;

      clock.tick(10 * 1000);
      expect(IITC.idle.isIdle()).to.be.true;
    });

    it('enters idle mode within REFRESH seconds while the page is hidden', () => {
      setVisibility('hidden');

      clock.tick((window.REFRESH - 10) * 1000);
      expect(IITC.idle.isIdle()).to.be.false;

      clock.tick(10 * 1000);
      expect(IITC.idle.isIdle()).to.be.true;
    });
  });

  describe('user activity', () => {
    it('leaves idle mode on a mouse move of more than 3 pixels', () => {
      const resume = sinon.spy();
      moveMouse(100, 100);
      IITC.idle.addResumeFunction(resume);
      IITC.idle.set();

      moveMouse(104, 100);

      expect(IITC.idle.isIdle()).to.be.false;
      expect(resume.calledOnce).to.be.true;
    });

    it('ignores a mouse move of 3 pixels or less', () => {
      moveMouse(100, 100);
      IITC.idle.set();

      moveMouse(103, 100);

      expect(IITC.idle.isIdle()).to.be.true;
    });

    it('leaves idle mode on a key press', () => {
      const resume = sinon.spy();
      IITC.idle.addResumeFunction(resume);
      IITC.idle.set();

      document.body.dispatchEvent(new document.defaultView.KeyboardEvent('keypress', { bubbles: true }));

      expect(IITC.idle.isIdle()).to.be.false;
      expect(resume.calledOnce).to.be.true;
    });
  });
});

describe('window idle globals', () => {
  it('are aliases of IITC.idle', () => {
    const aliases = {
      idleTime: 'time',
      _idleTimeLimit: '_timeLimit',
      idleReset: 'reset',
      idleSet: 'set',
      setupIdle: 'setup',
      isIdle: 'isIdle',
      _onResumeFunctions: '_onResumeFunctions',
      addResumeFunction: 'addResumeFunction',
    };
    for (const [oldName, newName] of Object.entries(aliases)) {
      expect(window[oldName], oldName).to.equal(IITC.idle[newName]);
    }
  });

  it('writes window.idleTime through to IITC.idle.time', () => {
    window.idleTime = 42;
    expect(IITC.idle.time).to.equal(42);
    IITC.idle.time = 0;
  });

  // the Android app resets the timer by assigning window.idleTime = 0
  it('leaves idle mode with the resume functions when window.idleTime is reset', () => {
    const resume = sinon.spy();
    IITC.idle._onResumeFunctions = [resume];
    IITC.idle._timeLimit = window.MAX_IDLE_TIME;
    IITC.idle.time = window.MAX_IDLE_TIME;

    window.idleTime = 0;

    expect(IITC.idle.isIdle()).to.be.false;
    expect(resume.calledOnce).to.be.true;
    IITC.idle._onResumeFunctions = [];
  });
});
