import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../core/code/utils.js');
await import('../core/code/_deprecated.js');

// the modules replace window globals that other spec files mock
// keep their values here and put them on window only while these specs run
const globals = [
  'postAjax',
  'outOfDateUserPrompt',
  'userLoggedOutPrompt',
  'requests',
  'startRefreshTimeout',
  'activeRequests',
  'failedRequestCount',
  'latestFailedRequestTime',
  'blockOutOfDateRequests',
  'niantic_params',
];
const snapshot = () => Object.fromEntries(globals.map((name) => [name, Object.getOwnPropertyDescriptor(window, name)]));
const apply = (descriptors) => {
  for (const [name, descriptor] of Object.entries(descriptors)) {
    if (descriptor) Object.defineProperty(window, name, descriptor);
    else delete window[name];
  }
};

const mocks = snapshot();
await import('../core/code/requests.js');
await import('../core/code/requests_params.js');
await import('../core/code/chat_refresh.js');
const modules = snapshot();
apply(mocks);

const VERSION = '0123456789abcdef0123456789abcdef01234567';

// a stand-in for the browser XMLHttpRequest, so that each spec answers the requests jQuery sends
const sent = [];
class FakeXHR {
  readyState = 0;
  status = 0;
  statusText = '';
  responseText = '';
  requestHeaders = {};
  open(method, url) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name, value) {
    this.requestHeaders[name] = value;
  }
  send(body) {
    this.body = body;
    sent.push(this);
  }
  abort() {}
  getAllResponseHeaders() {
    return 'Content-Type: application/json\r\n';
  }
  respond(status, text, statusText = 'OK') {
    this.readyState = 4;
    this.status = status;
    this.statusText = statusText;
    this.responseText = text;
    this.onload();
  }
}

describe('IITC.requests', () => {
  let clock;
  let dialog;
  let statusbar;
  let originalXhr;
  let originalStatusbar;
  let originalCookie;

  before(() => {
    apply(modules);
    originalXhr = $.ajaxSettings.xhr;
    $.ajaxSettings.xhr = () => new FakeXHR();
    originalStatusbar = IITC.statusbar;
    originalCookie = document.cookie;
  });

  after(() => {
    apply(mocks);
    $.ajaxSettings.xhr = originalXhr;
    if (originalStatusbar) IITC.statusbar = originalStatusbar;
    else delete IITC.statusbar;
    document.cookie = originalCookie;
  });

  beforeEach(() => {
    clock = sinon.useFakeTimers({ now: 1000000, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    sent.length = 0;
    IITC.requests._stockParams = { CURRENT_VERSION: VERSION };
    IITC.requests._active = [];
    IITC.requests._failedCount = 0;
    IITC.requests._latestFailureTime = undefined;
    IITC.requests._blocked = false;
    statusbar = { update: sinon.spy() };
    IITC.statusbar = { map: statusbar };
    dialog = sinon.stub(window, 'dialog');
    document.cookie = 'csrftoken=token1';
  });

  afterEach(() => {
    // end the requests a spec leaves open, as jQuery counts them in $.active
    IITC.requests._active.slice().forEach((request) => request.abort?.());
    clock.restore();
    dialog.restore();
  });

  it('posts the data and the version as JSON to /r/<action>', () => {
    const data = { guid: 'guid1' };
    IITC.requests.post('getPortalDetails', data, () => {});

    expect(sent).to.have.lengthOf(1);
    const request = sent[0];
    expect(request.method).to.equal('POST');
    expect(request.url).to.equal('/r/getPortalDetails');
    expect(JSON.parse(request.body)).to.deep.equal({ guid: 'guid1', v: VERSION });
    expect(request.requestHeaders['Content-Type']).to.equal('application/json; charset=utf-8');
    expect(request.requestHeaders['X-CSRFToken']).to.equal('token1');
    expect(data).to.deep.equal({ guid: 'guid1' });
  });

  it('passes the parsed response to the success callback', () => {
    const success = sinon.spy();
    const error = sinon.spy();
    const jqXHR = IITC.requests.post('getPortalDetails', { guid: 'guid1' }, success, error);

    sent[0].respond(200, '{"result":[1,2]}');

    expect(success.calledOnce).to.be.true;
    expect(success.firstCall.args).to.deep.equal([{ result: [1, 2] }, 'success', jqXHR]);
    expect(error.called).to.be.false;
    expect(IITC.requests._failedCount).to.equal(0);
  });

  it('keeps a request in the active requests until it ends', () => {
    const noop = () => {};
    const first = IITC.requests.post('getPortalDetails', {}, noop, noop);
    const second = IITC.requests.post('getPortalDetails', {}, noop, noop);

    expect(IITC.requests._active).to.deep.equal([first, second]);
    expect(statusbar.update.calledTwice).to.be.true;

    sent[0].respond(200, '{}');
    expect(IITC.requests._active).to.deep.equal([second]);

    sent[1].respond(500, '', 'Internal Server Error');
    expect(IITC.requests._active).to.be.empty;
    expect(statusbar.update.callCount).to.equal(4);
  });

  it('counts a failed request and passes the error to the error callback', () => {
    const success = sinon.spy();
    const error = sinon.spy();
    const jqXHR = IITC.requests.post('getPortalDetails', {}, success, error);

    sent[0].respond(500, '', 'Internal Server Error');

    expect(success.called).to.be.false;
    expect(error.calledOnce).to.be.true;
    expect(error.firstCall.args).to.deep.equal([jqXHR, 'error', 'Internal Server Error']);
    expect(jqXHR.status).to.equal(500);
    expect(IITC.requests._failedCount).to.equal(1);
    expect(IITC.requests._latestFailureTime).to.equal(Date.now());
  });

  it('clears the failure count with the next request, two minutes after the last failure', () => {
    IITC.requests.post('getPortalDetails', {}, () => {});
    sent[0].respond(500, '', 'Internal Server Error');

    clock.tick(120 * 1000);
    IITC.requests.post('getPortalDetails', {}, () => {});
    expect(IITC.requests._failedCount).to.equal(1);

    clock.tick(1);
    IITC.requests.post('getPortalDetails', {}, () => {});
    expect(IITC.requests._failedCount).to.equal(0);
    expect(IITC.requests._latestFailureTime).to.be.undefined;
  });

  it('aborts every active request', () => {
    const errors = [1, 2, 3, 4].map(() => sinon.spy());
    const requests = errors.map((error) => IITC.requests.post('getPlexts', {}, () => {}, error));

    IITC.requests._abortAll();

    errors.forEach((error, i) => {
      expect(error.calledOnce).to.be.true;
      expect(error.firstCall.args).to.deep.equal([requests[i], 'abort', 'abort']);
    });
    expect(IITC.requests._active).to.be.empty;
    expect(IITC.requests._failedCount).to.equal(0);
  });

  it('keeps the active requests when _remove gets a request not in the list', () => {
    const first = {};
    const second = {};
    IITC.requests._add(first);
    IITC.requests._add(second);

    IITC.requests._remove({});

    expect(IITC.requests._active).to.deep.equal([first, second]);
  });

  it('reports an out of date response as an error and blocks the requests', () => {
    const success = sinon.spy();
    const error = sinon.spy();
    const jqXHR = IITC.requests.post('getPortalDetails', {}, success, error);

    sent[0].respond(200, '{"error":"out of date"}');

    expect(success.called).to.be.false;
    expect(error.calledOnce).to.be.true;
    expect(error.firstCall.args).to.deep.equal([jqXHR, 'success', "data.error == 'out of date'"]);
    expect(IITC.requests._failedCount).to.equal(1);
    expect(dialog.calledOnce).to.be.true;
    expect(dialog.firstCall.args[0].title).to.equal('Reload IITC');
    expect(IITC.requests._blocked).to.be.true;
  });

  it('asks to log in when the response is not JSON, and blocks the requests', () => {
    const error = sinon.spy();
    const jqXHR = IITC.requests.post('getPortalDetails', {}, () => {}, error);

    sent[0].respond(200, '<!DOCTYPE html><title>Sign in</title>');

    expect(error.calledOnce).to.be.true;
    const [xhr, textStatus, errorThrown] = error.firstCall.args;
    expect(xhr).to.equal(jqXHR);
    expect(textStatus).to.equal('parsererror');
    expect(errorThrown).to.be.an.instanceof(SyntaxError);
    expect(IITC.requests._failedCount).to.equal(1);
    expect(dialog.calledOnce).to.be.true;
    expect(dialog.firstCall.args[0].title).to.equal('Log into Intel');
    expect(IITC.requests._blocked).to.be.true;
  });

  it('sends nothing while the requests are blocked, and calls the error callback later', () => {
    IITC.requests._blocked = true;
    const error = sinon.spy();

    const result = IITC.requests.post('getPortalDetails', {}, () => {}, error);

    expect(result).to.be.undefined;
    expect(sent).to.be.empty;
    expect(error.called).to.be.false;
    expect(IITC.requests._failedCount).to.equal(1);
    expect(IITC.requests._latestFailureTime).to.equal(Date.now());

    clock.tick(10);
    expect(error.calledOnce).to.be.true;
    expect(error.firstCall.args).to.deep.equal([null, undefined, 'window.blockOutOfDateRequests is set']);
  });

  it('opens one prompt while the requests are blocked, and unblocks them when it closes', () => {
    IITC.requests.post('getPortalDetails', {}, () => {});
    IITC.requests.post('getPortalDetails', {}, () => {});

    sent[0].respond(200, '{"error":"out of date"}');
    sent[1].respond(200, '{"error":"out of date"}');
    expect(dialog.calledOnce).to.be.true;

    dialog.firstCall.args[0].close();
    expect(IITC.requests._blocked).to.be.false;

    IITC.requests.post('getPortalDetails', {}, () => {});
    expect(sent).to.have.lengthOf(3);
  });

  it('runs without an error callback', () => {
    IITC.requests.post('getPortalDetails', {}, () => {});
    expect(() => sent[0].respond(500, '', 'Internal Server Error')).to.not.throw();

    IITC.requests._blocked = true;
    IITC.requests.post('getPortalDetails', {}, () => {});
    expect(() => clock.tick(10)).to.not.throw();
    expect(IITC.requests._failedCount).to.equal(2);
  });

  describe('stock parameters', () => {
    const ZOOM_TO_LEVEL = [8, 8, 8, 8, 7, 7, 7, 6, 6, 5, 4, 4, 3, 2, 2, 1, 1];
    const TILES_PER_EDGE = [1, 1, 1, 40, 40, 80, 80, 320, 1000, 2000, 2000, 4000, 8000, 16000, 16000, 32000];

    // minified names of the stock script, as _extractParams looks for them on window
    const stockNames = ['Qb', 'Za', 'Zb'];

    const addStockScript = () => {
      // a prototype method of the stock script that sends the version
      window.Qb = function () {};
      window.Qb.prototype.Xc = new Function('a', `var b = {"X-CSRFToken": c};a.v="${VERSION}";`);
      window.Za = ZOOM_TO_LEVEL;
      window.Zb = TILES_PER_EDGE;
    };

    afterEach(() => {
      for (const name of stockNames) delete window[name];
    });

    it('keeps the parameters found and sends the version found', () => {
      addStockScript();
      IITC.requests._stockParams = undefined;

      IITC.requests._setup();
      IITC.requests.post('getPortalDetails', {}, () => {});

      expect(IITC.requests._stockParams).to.deep.equal({ CURRENT_VERSION: VERSION, ZOOM_TO_LEVEL, TILES_PER_EDGE });
      expect(JSON.parse(sent[0].body).v).to.equal(VERSION);
    });

    it('shows a dialog and throws when the stock script has no version', () => {
      expect(() => IITC.requests._setup()).to.throw('CURRENT_VERSION');
      expect(dialog.calledOnce).to.be.true;
      expect(dialog.firstCall.args[0].title).to.equal('IITC Broken');
    });
  });

  describe('window globals', () => {
    it('are aliases of IITC.requests', () => {
      // values other than the initial ones, so that a missing alias fails
      IITC.requests._failedCount = 2;
      IITC.requests._latestFailureTime = 999000;
      IITC.requests._blocked = true;
      const aliases = {
        postAjax: 'post',
        activeRequests: '_active',
        failedRequestCount: '_failedCount',
        latestFailedRequestTime: '_latestFailureTime',
        blockOutOfDateRequests: '_blocked',
        niantic_params: '_stockParams',
      };
      for (const [oldName, newName] of Object.entries(aliases)) {
        expect(window[oldName], oldName).to.equal(IITC.requests[newName]);
      }
    });

    // comm.js counts a response without a result through the legacy global
    it('change the state of IITC.requests when assigned', () => {
      window.failedRequestCount++;
      window.blockOutOfDateRequests = true;

      expect(IITC.requests._failedCount).to.equal(1);
      expect(IITC.requests._blocked).to.be.true;
    });

    it('open the prompts through window.outOfDateUserPrompt and window.userLoggedOutPrompt', () => {
      window.outOfDateUserPrompt();
      dialog.firstCall.args[0].close();
      window.userLoggedOutPrompt();

      expect(dialog.calledTwice).to.be.true;
      expect(dialog.firstCall.args[0].title).to.equal('Reload IITC');
      expect(dialog.secondCall.args[0].title).to.equal('Log into Intel');
      expect(IITC.requests._blocked).to.be.true;
    });

    it('track and abort the requests through window.requests', () => {
      const abort = sinon.spy();
      const request = { abort };

      window.requests.add(request);
      expect(IITC.requests._active).to.deep.equal([request]);

      window.requests.remove(request);
      expect(IITC.requests._active).to.be.empty;

      window.requests.add(request);
      window.requests.abort();
      expect(abort.calledOnce).to.be.true;
      expect(IITC.requests._active).to.be.empty;
    });
  });

  describe('refresh timer', () => {
    // at zoom 16 the default delay is REFRESH + ZOOM_LEVEL_ADJ * (18 - 16) seconds
    const DEFAULT_DELAY = (30 + 5 * 2) * 1000;

    let refresh;
    let isIdle;
    let originalMap;

    before(() => {
      originalMap = window.map;
      window.map = { getZoom: () => 16 };
      window.ZOOM_LEVEL_ADJ = 5;
      window.MINIMUM_OVERRIDE_REFRESH = 10;
    });

    after(() => {
      window.map = originalMap;
      delete window.ZOOM_LEVEL_ADJ;
      delete window.MINIMUM_OVERRIDE_REFRESH;
      delete window.refreshTimeout;
    });

    beforeEach(() => {
      refresh = sinon.spy();
      window.requests._onRefreshFunctions = [];
      window.requests._lastRefreshTime = 0;
      window.refreshTimeout = undefined;
      window.requests.addRefreshFunction(refresh);
      isIdle = sinon.stub(IITC.idle, 'isIdle').returns(false);
    });

    afterEach(() => {
      isIdle.restore();
    });

    it('refreshes after the default delay, and again after each refresh', () => {
      window.startRefreshTimeout();

      clock.tick(DEFAULT_DELAY - 1);
      expect(refresh.called).to.be.false;
      clock.tick(1);
      expect(refresh.calledOnce).to.be.true;
      clock.tick(DEFAULT_DELAY);
      expect(refresh.calledTwice).to.be.true;
    });

    it('refreshes after the delay given, but not sooner than the minimum after the latest refresh', () => {
      window.startRefreshTimeout(100);
      clock.tick(100);
      expect(refresh.calledOnce).to.be.true;

      window.startRefreshTimeout(100);
      clock.tick(10 * 1000 - 1);
      expect(refresh.calledOnce).to.be.true;
      clock.tick(1);
      expect(refresh.calledTwice).to.be.true;
    });

    it('keeps only the latest refresh scheduled', () => {
      window.startRefreshTimeout(100);
      window.startRefreshTimeout(200);

      clock.tick(199);
      expect(refresh.called).to.be.false;
      clock.tick(1);
      expect(refresh.calledOnce).to.be.true;
    });

    it('stops the refresh when the delay is -1', () => {
      window.startRefreshTimeout(100);
      window.startRefreshTimeout(-1);

      clock.tick(10 * DEFAULT_DELAY);
      expect(refresh.called).to.be.false;
    });

    it('skips the refresh functions while idle, and refreshes later', () => {
      isIdle.returns(true);
      window.startRefreshTimeout(100);
      clock.tick(100);
      expect(refresh.called).to.be.false;

      isIdle.returns(false);
      clock.tick(DEFAULT_DELAY);
      expect(refresh.calledOnce).to.be.true;
    });

    // plugins pause the chat refresh this way
    it('pauses while a plugin replaces the refresh functions, and resumes when it puts them back', () => {
      const saved = window.requests._onRefreshFunctions;
      window.requests._onRefreshFunctions = [];
      window.startRefreshTimeout(100);
      clock.tick(100);
      expect(refresh.called).to.be.false;

      window.requests._onRefreshFunctions = saved;
      clock.tick(DEFAULT_DELAY);
      expect(refresh.calledOnce).to.be.true;
    });
  });
});
