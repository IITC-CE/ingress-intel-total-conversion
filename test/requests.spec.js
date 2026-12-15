import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../core/code/utils.js');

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
  'statusTotalMapTiles',
  'statusCachedMapTiles',
  'statusSuccessMapTiles',
  'statusStaleMapTiles',
  'statusErrorMapTiles',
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
await import('../core/code/send_request.js');
await import('../core/code/request_handling.js');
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

describe('postAjax', () => {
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
    window.niantic_params = { CURRENT_VERSION: VERSION };
    window.activeRequests = [];
    window.failedRequestCount = 0;
    delete window.latestFailedRequestTime;
    delete window.blockOutOfDateRequests;
    statusbar = { update: sinon.spy() };
    IITC.statusbar = { map: statusbar };
    dialog = sinon.stub(window, 'dialog');
    document.cookie = 'csrftoken=token1';
  });

  afterEach(() => {
    // end the requests a spec leaves open, as jQuery counts them in $.active
    window.activeRequests.slice().forEach((request) => request.abort?.());
    clock.restore();
    dialog.restore();
  });

  it('posts the data and the version as JSON to /r/<action>', () => {
    const data = { guid: 'guid1' };
    window.postAjax('getPortalDetails', data, () => {});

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
    const jqXHR = window.postAjax('getPortalDetails', { guid: 'guid1' }, success, error);

    sent[0].respond(200, '{"result":[1,2]}');

    expect(success.calledOnce).to.be.true;
    expect(success.firstCall.args).to.deep.equal([{ result: [1, 2] }, 'success', jqXHR]);
    expect(error.called).to.be.false;
    expect(window.failedRequestCount).to.equal(0);
  });

  it('keeps a request in activeRequests until it ends', () => {
    const noop = () => {};
    const first = window.postAjax('getPortalDetails', {}, noop, noop);
    const second = window.postAjax('getPortalDetails', {}, noop, noop);

    expect(window.activeRequests).to.deep.equal([first, second]);
    expect(statusbar.update.calledTwice).to.be.true;

    sent[0].respond(200, '{}');
    expect(window.activeRequests).to.deep.equal([second]);

    sent[1].respond(500, '', 'Internal Server Error');
    expect(window.activeRequests).to.be.empty;
    expect(statusbar.update.callCount).to.equal(4);
  });

  it('counts a failed request and passes the error to the error callback', () => {
    const success = sinon.spy();
    const error = sinon.spy();
    const jqXHR = window.postAjax('getPortalDetails', {}, success, error);

    sent[0].respond(500, '', 'Internal Server Error');

    expect(success.called).to.be.false;
    expect(error.calledOnce).to.be.true;
    expect(error.firstCall.args).to.deep.equal([jqXHR, 'error', 'Internal Server Error']);
    expect(jqXHR.status).to.equal(500);
    expect(window.failedRequestCount).to.equal(1);
    expect(window.latestFailedRequestTime).to.equal(Date.now());
  });

  it('clears the failure count with the next request, two minutes after the last failure', () => {
    window.postAjax('getPortalDetails', {}, () => {});
    sent[0].respond(500, '', 'Internal Server Error');

    clock.tick(120 * 1000);
    window.postAjax('getPortalDetails', {}, () => {});
    expect(window.failedRequestCount).to.equal(1);

    clock.tick(1);
    window.postAjax('getPortalDetails', {}, () => {});
    expect(window.failedRequestCount).to.equal(0);
    expect(window.latestFailedRequestTime).to.be.undefined;
  });

  it('aborts every active request with requests.abort', () => {
    const errors = [1, 2, 3, 4].map(() => sinon.spy());
    const requests = errors.map((error) => window.postAjax('getPlexts', {}, () => {}, error));

    window.requests.abort();

    errors.forEach((error, i) => {
      expect(error.calledOnce).to.be.true;
      expect(error.firstCall.args).to.deep.equal([requests[i], 'abort', 'abort']);
    });
    expect(window.activeRequests).to.be.empty;
    expect(window.failedRequestCount).to.equal(0);
  });

  it('keeps the active requests when requests.remove gets a request not in the list', () => {
    const first = {};
    const second = {};
    window.requests.add(first);
    window.requests.add(second);

    window.requests.remove({});

    expect(window.activeRequests).to.deep.equal([first, second]);
  });

  it('reports an out of date response as an error and blocks the requests', () => {
    const success = sinon.spy();
    const error = sinon.spy();
    const jqXHR = window.postAjax('getPortalDetails', {}, success, error);

    sent[0].respond(200, '{"error":"out of date"}');

    expect(success.called).to.be.false;
    expect(error.calledOnce).to.be.true;
    expect(error.firstCall.args).to.deep.equal([jqXHR, 'success', "data.error == 'out of date'"]);
    expect(window.failedRequestCount).to.equal(1);
    expect(dialog.calledOnce).to.be.true;
    expect(dialog.firstCall.args[0].title).to.equal('Reload IITC');
    expect(window.blockOutOfDateRequests).to.be.true;
  });

  it('asks to log in when the response is not JSON, and blocks the requests', () => {
    const error = sinon.spy();
    const jqXHR = window.postAjax('getPortalDetails', {}, () => {}, error);

    sent[0].respond(200, '<!DOCTYPE html><title>Sign in</title>');

    expect(error.calledOnce).to.be.true;
    const [xhr, textStatus, errorThrown] = error.firstCall.args;
    expect(xhr).to.equal(jqXHR);
    expect(textStatus).to.equal('parsererror');
    expect(errorThrown).to.be.an.instanceof(SyntaxError);
    expect(window.failedRequestCount).to.equal(1);
    expect(dialog.calledOnce).to.be.true;
    expect(dialog.firstCall.args[0].title).to.equal('Log into Intel');
    expect(window.blockOutOfDateRequests).to.be.true;
  });

  it('sends nothing while the requests are blocked, and calls the error callback later', () => {
    window.blockOutOfDateRequests = true;
    const error = sinon.spy();

    const result = window.postAjax('getPortalDetails', {}, () => {}, error);

    expect(result).to.be.undefined;
    expect(sent).to.be.empty;
    expect(error.called).to.be.false;
    expect(window.failedRequestCount).to.equal(1);
    expect(window.latestFailedRequestTime).to.equal(Date.now());

    clock.tick(10);
    expect(error.calledOnce).to.be.true;
    expect(error.firstCall.args).to.deep.equal([null, undefined, 'window.blockOutOfDateRequests is set']);
  });

  it('opens one prompt while the requests are blocked, and unblocks them when it closes', () => {
    window.postAjax('getPortalDetails', {}, () => {});
    window.postAjax('getPortalDetails', {}, () => {});

    sent[0].respond(200, '{"error":"out of date"}');
    sent[1].respond(200, '{"error":"out of date"}');
    expect(dialog.calledOnce).to.be.true;

    dialog.firstCall.args[0].close();
    expect(window.blockOutOfDateRequests).to.be.undefined;

    window.postAjax('getPortalDetails', {}, () => {});
    expect(sent).to.have.lengthOf(3);
  });

  it('runs without an error callback', () => {
    window.postAjax('getPortalDetails', {}, () => {});
    expect(() => sent[0].respond(500, '', 'Internal Server Error')).to.not.throw();

    window.blockOutOfDateRequests = true;
    window.postAjax('getPortalDetails', {}, () => {});
    expect(() => clock.tick(10)).to.not.throw();
    expect(window.failedRequestCount).to.equal(2);
  });
});
