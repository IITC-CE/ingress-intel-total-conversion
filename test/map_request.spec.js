import { describe, it, before, after, beforeEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

before(async () => {
  globalThis.window.layerChooser = { addOverlay() {} };
  globalThis.IITC.statusbar = { map: { update() {} } };

  await import('../core/code/map.js');
  await import('../core/code/map_cache.js');
  await import('../core/code/map_renderer.js');
  await import('../core/code/map_debug.js');
  await import('../core/code/map_request.js');
});

describe('IITC.map.Request', () => {
  it('wires up cache, renderer and debug tiles on construction', () => {
    const req = new IITC.map.Request();
    expect(req.cache).to.be.instanceOf(IITC.map.Cache);
    expect(req.renderer).to.be.instanceOf(IITC.map.Renderer);
    expect(req.debugTiles).to.be.instanceOf(IITC.map.DebugTiles);
    expect(req.render).to.equal(req.renderer);
  });

  it('sets an initial startup status', () => {
    const req = new IITC.map.Request();
    expect(req.getStatus().short).to.equal('startup');
  });

  it('setStatus / getStatus round-trip', () => {
    const req = new IITC.map.Request();
    req.setStatus('loading', 'Tiles: 1 loaded', 0.5);
    expect(req.getStatus()).to.deep.equal({ short: 'loading', long: 'Tiles: 1 loaded', progress: 0.5 });
  });

  it('keeps the request queue stopped while the map moves', () => {
    const req = new IITC.map.Request();
    const delayProcessRequestQueue = sinon.stub(req, 'delayProcessRequestQueue');
    req.activeRequestCount = 2;

    req.mapMoveStart();
    req.handleResponse({ result: { map: {} } }, [], true);
    expect(delayProcessRequestQueue.called).to.be.false;

    // as the end of the move does
    req.pauseRenderQueue(false);
    req.handleResponse({ result: { map: {} } }, [], true);
    expect(delayProcessRequestQueue.calledOnce).to.be.true;
  });

  it('setStatus notifies the status bar', () => {
    const req = new IITC.map.Request();
    IITC.statusbar.map.update = sinon.spy(); // reset after the constructor's own setStatus call
    req.setStatus('loading');
    expect(IITC.statusbar.map.update.calledOnce).to.be.true;
  });
});

describe('IITC.map.Request tile requests', () => {
  let requests;
  let sent;

  before(() => {
    requests = IITC.requests;
  });

  after(() => {
    if (requests) IITC.requests = requests;
    else delete IITC.requests;
  });

  beforeEach(() => {
    sent = [];
    // a request that ends when the test answers it or when it is aborted
    IITC.requests = {
      post: (action, data, { signal }) =>
        new Promise((resolve, reject) => {
          const controller = new AbortController();
          sent.push({ data, signal, abort: () => controller.abort(), resolve });
          signal.addEventListener('abort', () => reject({ reason: 'abort' }));
          controller.signal.addEventListener('abort', () => reject({ reason: 'abort' }));
        }),
    };
  });

  it('aborts the requests that have no tile of the view, and frees their places', async () => {
    const req = new IITC.map.Request();
    const handleResponse = sinon.spy(req, 'handleResponse');
    const delayProcessRequestQueue = sinon.stub(req, 'delayProcessRequestQueue');
    req.queuedTiles = { a: 'a', b: 'b', c: 'c' };
    req.sendTileRequest(['a']);
    req.sendTileRequest(['b', 'c']);
    expect(req.activeRequestCount).to.equal(2);

    // the new view needs b, but not a and c
    req.queuedTiles = { b: 'b', d: 'd' };
    req.abortUnneededRequests();
    await Promise.resolve();

    expect(sent[0].signal.aborted).to.be.true;
    expect(sent[1].signal.aborted).to.be.false;
    expect(req.activeRequestCount).to.equal(1);
    expect(req.requestedTiles).to.deep.equal({ b: true, c: true });
    expect(handleResponse.called).to.be.false;
    expect(delayProcessRequestQueue.called).to.be.false;
  });

  it('requests the tiles of an aborted request again, if the view needs them', async () => {
    const req = new IITC.map.Request();
    const delayProcessRequestQueue = sinon.stub(req, 'delayProcessRequestQueue');
    req.queuedTiles = { a: 'a' };
    req.sendTileRequest(['a']);

    // an abort from outside, as window.requests.abort() does
    sent[0].abort();
    await Promise.resolve();

    expect(req.requestedTiles).to.deep.equal({});
    expect(delayProcessRequestQueue.calledOnce).to.be.true;
  });

  it('waits for the end of the map move to request the tiles of an aborted request again', async () => {
    const req = new IITC.map.Request();
    const delayProcessRequestQueue = sinon.stub(req, 'delayProcessRequestQueue');
    req.queuedTiles = { a: 'a' };
    req.sendTileRequest(['a']);
    req.renderQueuePaused = true;

    sent[0].abort();
    await Promise.resolve();

    expect(req.requestedTiles).to.deep.equal({});
    expect(delayProcessRequestQueue.called).to.be.false;
  });

  it('passes the response of a request on, and forgets the request', async () => {
    const req = new IITC.map.Request();
    const handleResponse = sinon.stub(req, 'handleResponse');
    req.queuedTiles = { a: 'a' };
    req.sendTileRequest(['a']);
    const data = { result: { map: {} } };

    sent[0].resolve(data);
    await Promise.resolve();

    expect(handleResponse.calledOnceWith(data, ['a'], true)).to.be.true;
    expect(req.tileRequests.size).to.equal(0);
  });
});

describe('IITC.map map-class legacy aliases', () => {
  it('keeps window.MapDataRequest and window.Render pointing at the classes', () => {
    expect(window.MapDataRequest).to.equal(IITC.map.Request);
    expect(window.Render).to.equal(IITC.map.Renderer);
    expect(window.RenderDebugTiles).to.equal(IITC.map.DebugTiles);
  });
});
