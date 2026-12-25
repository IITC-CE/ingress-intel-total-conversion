import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, setImmediate, process */
/* eslint-disable no-unused-expressions */

await import('../core/code/utils.js');
await import('../core/code/_deprecated.js');
await import('../core/code/inventory.js');

// the modules add window aliases
// keep them here and put them on window only while these specs run
const globals = [
  'outOfDateUserPrompt',
  'userLoggedOutPrompt',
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
const modules = snapshot();
apply(mocks);

const VERSION = '0123456789abcdef0123456789abcdef01234567';

// runs the promise callbacks that are due, as setImmediate is not a fake timer
const flush = () => new Promise((resolve) => setImmediate(resolve));

// sends a request, and keeps how it ends: { value } or { error }
const post = (action, data, options) => {
  const result = {};
  result.promise = IITC.requests.post(action, data, options).then(
    (value) => (result.value = value),
    (error) => (result.error = error)
  );
  return result;
};

// a stand-in for fetch, so that each spec answers the requests sent
const sent = [];
const fakeFetch = (url, options) =>
  new Promise((resolve, reject) => {
    const request = {
      url,
      method: options.method,
      headers: options.headers,
      body: options.body,
      // answers the request, and runs the promise callbacks that follow
      respond: (status, text, statusText = 'OK') => {
        resolve(new Response(text, { status, statusText }));
        return flush();
      },
      // fails as fetch does when the network fails
      fail: () => {
        reject(new TypeError('Failed to fetch'));
        return flush();
      },
      // the network fails after the headers, while the body loads
      failBody: () => {
        const body = new ReadableStream({ start: (stream) => stream.error(new TypeError('network error')) });
        resolve(new Response(body, { status: 200 }));
        return flush();
      },
    };
    // as fetch, reject at once for a signal that is aborted already
    const abort = () => reject(new DOMException('The operation was aborted', 'AbortError'));
    if (options.signal.aborted) return abort();
    options.signal.addEventListener('abort', abort);
    sent.push(request);
  });

describe('IITC.requests', () => {
  let clock;
  let dialog;
  let statusbar;
  let originalFetch;
  let originalStatusbar;
  let originalCookie;

  before(() => {
    apply(modules);
    originalFetch = globalThis.fetch;
    globalThis.fetch = fakeFetch;
    originalStatusbar = IITC.statusbar;
    originalCookie = document.cookie;
  });

  after(() => {
    apply(mocks);
    globalThis.fetch = originalFetch;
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
    // end the requests a spec leaves open
    IITC.requests._active.slice().forEach((request) => request.abort?.());
    clock.restore();
    dialog.restore();
  });

  it('posts the data and the version as JSON to /r/<action>', () => {
    const data = { guid: 'guid1' };
    post('getPortalDetails', data);

    expect(sent).to.have.lengthOf(1);
    const request = sent[0];
    expect(request.method).to.equal('POST');
    expect(request.url).to.equal('/r/getPortalDetails');
    expect(JSON.parse(request.body)).to.deep.equal({ guid: 'guid1', v: VERSION });
    expect(request.headers['Content-Type']).to.equal('application/json; charset=utf-8');
    expect(request.headers['X-CSRFToken']).to.equal('token1');
    expect(data).to.deep.equal({ guid: 'guid1' });
  });

  it('resolves with the parsed response', async () => {
    const result = post('getPortalDetails', { guid: 'guid1' });

    await sent[0].respond(200, '{"result":[1,2]}');
    await result.promise;

    expect(result.value).to.deep.equal({ result: [1, 2] });
    expect(IITC.requests._failedCount).to.equal(0);
  });

  it('keeps a request in the active requests until it ends', async () => {
    post('getPortalDetails', {});
    post('getPortalDetails', {});

    expect(IITC.requests._active).to.have.lengthOf(2);
    expect(statusbar.update.calledTwice).to.be.true;

    await sent[0].respond(200, '{}');
    expect(IITC.requests._active).to.have.lengthOf(1);

    await sent[1].respond(500, '', 'Internal Server Error');
    expect(IITC.requests._active).to.be.empty;
    expect(statusbar.update.callCount).to.equal(4);
  });

  it('counts a failed request and rejects with the response', async () => {
    const result = post('getPortalDetails', {});

    await sent[0].respond(500, 'oops', 'Internal Server Error');
    await result.promise;

    expect(result.error).to.be.an.instanceof(IITC.requests.RequestError);
    expect(result.error.reason).to.equal('error');
    expect(result.error.status).to.equal(500);
    expect(result.error.statusText).to.equal('Internal Server Error');
    expect(result.error.responseText).to.equal('oops');
    expect(IITC.requests._failedCount).to.equal(1);
    expect(IITC.requests._latestFailureTime).to.equal(Date.now());
  });

  it('rejects a network failure as an error', async () => {
    const result = post('getPortalDetails', {});

    await sent[0].fail();
    await result.promise;

    expect(result.error.reason).to.equal('error');
    expect(result.error.status).to.equal(0);
    expect(result.error.cause).to.be.an.instanceof(TypeError);
    expect(IITC.requests._failedCount).to.equal(1);
  });

  it('rejects a network failure while the body loads without a status', async () => {
    const result = post('getPortalDetails', {});

    await sent[0].failBody();
    await result.promise;

    expect(result.error.reason).to.equal('error');
    expect(result.error.status).to.equal(0);
  });

  it('resolves with no data for a response with no content', async () => {
    const result = post('getPortalDetails', {});

    await sent[0].respond(204, null, 'No Content');
    await result.promise;

    expect(result.value).to.be.undefined;
    expect(dialog.called).to.be.false;
    expect(IITC.requests._failedCount).to.equal(0);
  });

  it('rejects a request it cannot build, and does not keep it in the active requests', async () => {
    IITC.requests._stockParams = undefined;

    const result = post('getPortalDetails', {});
    await result.promise;

    expect(result.error).to.be.an.instanceof(TypeError);
    expect(sent).to.be.empty;
    expect(IITC.requests._active).to.be.empty;
  });

  it('clears the failure count and updates the status bar a minute after the last failure', async () => {
    post('getPortalDetails', {});
    await sent[0].respond(500, '', 'Internal Server Error');
    clock.tick(30 * 1000);
    post('getPortalDetails', {});
    await sent[1].respond(500, '', 'Internal Server Error');

    clock.tick(60 * 1000 - 1);
    expect(IITC.requests._failedCount).to.equal(2);

    statusbar.update.resetHistory();
    clock.tick(1);
    expect(IITC.requests._failedCount).to.equal(0);
    expect(IITC.requests._latestFailureTime).to.be.undefined;
    expect(statusbar.update.calledOnce).to.be.true;
  });

  it('aborts every active request', async () => {
    const results = [1, 2, 3, 4].map(() => post('getPlexts', {}));
    // entries that leave the list as soon as they are aborted, as a plugin can add them
    const entries = [1, 2].map(() => {
      const entry = { abort: sinon.spy(() => IITC.requests._remove(entry)) };
      IITC.requests._add(entry);
      return entry;
    });
    IITC.requests._failedCount = 3;

    IITC.requests._abortAll();
    await flush();

    results.forEach((result) => expect(result.error.reason).to.equal('abort'));
    entries.forEach((entry) => expect(entry.abort.calledOnce).to.be.true);
    expect(IITC.requests._active).to.be.empty;
    expect(IITC.requests._failedCount).to.equal(0);
  });

  it('aborts a request when its signal aborts, and does not count it as failed', async () => {
    const controller = new AbortController();
    const result = post('getPlexts', {}, { signal: controller.signal });
    const other = post('getPlexts', {});

    controller.abort();
    await result.promise;

    expect(result.error.reason).to.equal('abort');
    expect(other.error).to.be.undefined;
    expect(IITC.requests._active).to.have.lengthOf(1);
    expect(IITC.requests._failedCount).to.equal(0);
    expect(IITC.requests._latestFailureTime).to.be.undefined;
  });

  it('aborts a request at once when its signal is aborted already', async () => {
    const result = post('getPlexts', {}, { signal: AbortSignal.abort() });
    await result.promise;

    expect(result.error.reason).to.equal('abort');
    expect(IITC.requests._active).to.be.empty;
  });

  it('stops listening to the signal when the request ends', async () => {
    const controller = new AbortController();
    const removeEventListener = sinon.spy(controller.signal, 'removeEventListener');
    const result = post('getPlexts', {}, { signal: controller.signal });

    IITC.requests._abortAll();
    await result.promise.catch(() => {});

    expect(removeEventListener.calledWith('abort')).to.be.true;
  });

  it('keeps the active requests when _remove gets a request not in the list', () => {
    const first = {};
    const second = {};
    IITC.requests._add(first);
    IITC.requests._add(second);

    IITC.requests._remove({});

    expect(IITC.requests._active).to.deep.equal([first, second]);
  });

  it('rejects an out of date response and blocks the requests', async () => {
    const result = post('getPortalDetails', {});

    await sent[0].respond(200, '{"error":"out of date"}');
    await result.promise;

    expect(result.error.reason).to.equal('out of date');
    expect(IITC.requests._failedCount).to.equal(1);
    expect(IITC.requests._latestFailureTime).to.equal(Date.now());
    expect(dialog.calledOnce).to.be.true;
    expect(dialog.firstCall.args[0].title).to.equal('Reload IITC');
    expect(IITC.requests._blocked).to.be.true;
  });

  it('asks to log in when the response is not JSON, and blocks the requests', async () => {
    const result = post('getPortalDetails', {});

    await sent[0].respond(200, '<!DOCTYPE html><title>Sign in</title>');
    await result.promise;

    expect(result.error.reason).to.equal('parsererror');
    expect(result.error.cause).to.be.an.instanceof(SyntaxError);
    expect(IITC.requests._failedCount).to.equal(1);
    expect(dialog.calledOnce).to.be.true;
    expect(dialog.firstCall.args[0].title).to.equal('Log into Intel');
    expect(IITC.requests._blocked).to.be.true;
  });

  it('sends nothing while the requests are blocked, and rejects later', async () => {
    IITC.requests._blocked = true;

    const result = post('getPortalDetails', {});
    await flush();

    expect(sent).to.be.empty;
    expect(result.error).to.be.undefined;
    expect(IITC.requests._failedCount).to.equal(1);
    expect(IITC.requests._latestFailureTime).to.equal(Date.now());

    clock.tick(10);
    await result.promise;
    expect(result.error.reason).to.equal('blocked');
  });

  it('opens one prompt while the requests are blocked, and unblocks them when it closes', async () => {
    post('getPortalDetails', {});
    post('getPortalDetails', {});

    await sent[0].respond(200, '{"error":"out of date"}');
    await sent[1].respond(200, '{"error":"out of date"}');
    expect(dialog.calledOnce).to.be.true;

    dialog.firstCall.args[0].close();
    expect(IITC.requests._blocked).to.be.false;

    post('getPortalDetails', {});
    expect(sent).to.have.lengthOf(3);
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
      post('getPortalDetails', {});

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

  // the callbacks get the arguments of a jQuery AJAX request, as plugins read them
  describe('window.postAjax', () => {
    it('passes the response to the success callback', async () => {
      const success = sinon.spy();
      const error = sinon.spy();
      const request = window.postAjax('getPortalDetails', { guid: 'guid1' }, success, error);

      await sent[0].respond(201, '{"result":[1,2]}', 'Created');
      await flush();

      expect(success.calledOnce).to.be.true;
      expect(success.firstCall.args).to.deep.equal([{ result: [1, 2] }, 'success', request]);
      expect(request).to.include({ status: 201, statusText: 'Created', responseText: '{"result":[1,2]}' });
      expect(error.called).to.be.false;
    });

    it('gives the request a text status when the response has no status text', async () => {
      const request = window.postAjax('getPortalDetails', {}, () => {});

      await sent[0].respond(200, '{}', '');
      await flush();

      expect(request.statusText).to.equal('success');
    });

    it('passes the request, the text status and the error to the error callback', async () => {
      const error = sinon.spy();
      const request = window.postAjax('getPortalDetails', {}, () => {}, error);

      await sent[0].respond(500, 'oops', 'Internal Server Error');
      await flush();

      expect(error.firstCall.args).to.deep.equal([request, 'error', 'Internal Server Error']);
      expect(request.status).to.equal(500);
      expect(request.statusText).to.equal('Internal Server Error');
      expect(request.responseText).to.equal('oops');
    });

    it('passes a network failure to the error callback', async () => {
      const error = sinon.spy();
      const request = window.postAjax('getPortalDetails', {}, () => {}, error);

      await sent[0].fail();

      expect(error.firstCall.args).to.deep.equal([request, 'error', '']);
      expect(request.status).to.equal(0);
      expect(request.statusText).to.equal('error');
    });

    it('aborts the request it returns', async () => {
      const error = sinon.spy();
      const request = window.postAjax('getPlexts', {}, () => {}, error);

      request.abort();
      await flush();

      expect(error.firstCall.args).to.deep.equal([request, 'abort', 'abort']);
      expect(request.statusText).to.equal('abort');
      expect(IITC.requests._active).to.be.empty;
    });

    it('passes an out of date response and a response that is not JSON to the error callback', async () => {
      const error = sinon.spy();
      const outOfDate = window.postAjax('getPortalDetails', {}, () => {}, error);
      const notJson = window.postAjax('getPortalDetails', {}, () => {}, error);

      await sent[0].respond(200, '{"error":"out of date"}');
      await sent[1].respond(200, '<!DOCTYPE html><title>Sign in</title>');
      await flush();

      expect(error.firstCall.args).to.deep.equal([outOfDate, 'success', "data.error == 'out of date'"]);
      const [request, textStatus, errorThrown] = error.secondCall.args;
      expect(request).to.equal(notJson);
      expect(textStatus).to.equal('parsererror');
      expect(errorThrown).to.be.an.instanceof(SyntaxError);
    });

    it('returns nothing while the requests are blocked, and calls the error callback later', async () => {
      IITC.requests._blocked = true;
      const error = sinon.spy();

      const request = window.postAjax('getPortalDetails', {}, () => {}, error);
      await flush();

      expect(request).to.be.undefined;
      expect(error.called).to.be.false;

      clock.tick(10);
      await flush();
      expect(error.firstCall.args).to.deep.equal([null, undefined, 'window.blockOutOfDateRequests is set']);
    });

    it('runs without an error callback', async () => {
      const unhandled = sinon.spy();
      process.on('unhandledRejection', unhandled);
      try {
        window.postAjax('getPortalDetails', {}, () => {});
        await sent[0].respond(500, '', 'Internal Server Error');

        IITC.requests._blocked = true;
        window.postAjax('getPortalDetails', {}, () => {});
        clock.tick(10);
        await flush();
      } finally {
        process.off('unhandledRejection', unhandled);
      }

      expect(unhandled.called).to.be.false;
    });
  });
});
