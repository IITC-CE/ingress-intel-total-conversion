import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

// Records the most recently constructed cache so tests can inspect it
let lastCache;

class MockDataCache {
  constructor() {
    lastCache = this;
    this.data = {};
    this.expireInterval = null;
  }
  startExpireInterval(seconds) {
    this.expireInterval = seconds;
  }
  get(guid) {
    return this.data[guid];
  }
  store(guid, dict) {
    this.data[guid] = dict;
    return true;
  }
  isFresh(guid) {
    return Object.hasOwn(this.data, guid);
  }
  remove(guid) {
    delete this.data[guid];
    return true;
  }
}

// portal_details builds its cache from IITC.map.Cache, so scope the mock to these suites and restore it afterwards
let originalCache;
function setupWithMockCache() {
  originalCache = IITC.map.Cache;
  IITC.map.Cache = MockDataCache;
  IITC.portal.details.setup();
}
function restoreCache() {
  IITC.map.Cache = originalCache;
}

before(async () => {
  // IITC.portal must exist for the module to attach .details and register aliases
  await import('../core/code/portal.js');
  // map.js declares IITC.map; map_cache.js provides the real IITC.map.Cache the mock stands in for
  await import('../core/code/map.js');
  await import('../core/code/map_cache.js');

  IITC.portal.decode = () => ({ mods: [1] });
  IITC.map.request = { renderer: { createPortalEntity: () => ({ options: { data: { guid: 'OK', image: null } } }) } };
  globalThis.Image = class {};

  await import('../core/code/portal_details.js');
});

describe('IITC.portal.details namespace', () => {
  it('keeps the legacy window.portalDetail namespace as an alias', () => {
    expect(window.portalDetail).to.equal(IITC.portal.details);
    expect(window.portalDetail.request).to.equal(IITC.portal.details.request);
  });
});

describe('IITC.portal.details cache', () => {
  beforeEach(setupWithMockCache);
  afterEach(restoreCache);

  it('setup initializes an expiring cache', () => {
    IITC.portal.details.setup();
    expect(lastCache).to.be.instanceOf(MockDataCache);
    expect(lastCache.expireInterval).to.equal(20);
  });

  it('store/get/isFresh/remove delegate to the cache', () => {
    IITC.portal.details.setup();
    expect(IITC.portal.details.isFresh('g')).to.be.false;

    IITC.portal.details.store('g', { value: 1 });
    expect(IITC.portal.details.get('g')).to.deep.equal({ value: 1 });
    expect(IITC.portal.details.isFresh('g')).to.be.true;

    IITC.portal.details.remove('g');
    expect(IITC.portal.details.isFresh('g')).to.be.false;
  });
});

describe('IITC.portal.details.request', () => {
  let requests;
  // a request of IITC.requests.post that answers at once
  const answer = (result) => ({ then: (onSuccess) => onSuccess(result) });
  const failure = () => ({ then: (onSuccess, onFailure) => onFailure({ reason: 'error' }) });
  const respondWith = (fakePost) => {
    IITC.requests = { post: sinon.stub().callsFake(fakePost) };
    return IITC.requests.post;
  };

  beforeEach(() => {
    requests = IITC.requests;
    setupWithMockCache();
  });

  afterEach(() => {
    restoreCache();
    if (requests) IITC.requests = requests;
    else delete IITC.requests;
  });

  it('de-duplicates concurrent requests for the same portal', () => {
    const post = respondWith(() => new Promise(() => {})); // never settles -> request stays pending

    const first = IITC.portal.details.request('DUP');
    const second = IITC.portal.details.request('DUP');

    expect(post.calledOnceWith('getPortalDetails', { guid: 'DUP' })).to.be.true;
    expect(first).to.equal(second);
  });

  it('stores details and fires portalDetailLoaded on success', () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    respondWith(() => answer({ result: new Array(14).fill(0) }));

    IITC.portal.details.request('OK');

    expect(IITC.portal.details.get('OK')).to.deep.equal({ mods: [1] });
    expect(window.runHooks.calledWith('portalDetailLoaded', sinon.match({ success: true }))).to.be.true;
  });

  it('fires portalDetailLoaded with success=false on failure', () => {
    window.runHooks = sinon.spy();
    respondWith(failure);

    IITC.portal.details.request('FAIL');

    expect(window.runHooks.calledWith('portalDetailLoaded', sinon.match({ success: false }))).to.be.true;
  });

  it('resolves a native promise and keeps jQuery-style .done() for compatibility', async () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    respondWith(() => answer({ result: new Array(14).fill(0) }));

    const promise = IITC.portal.details.request('DONE');

    const doneData = await new Promise((resolve) => {
      const returned = promise.done((data) => resolve(data));
      expect(returned).to.equal(promise); // .done returns the same promise for chaining
    });
    expect(doneData).to.deep.equal({ guid: 'OK', image: null });

    // the same value is available via a native await
    expect(await promise).to.deep.equal({ guid: 'OK', image: null });
  });

  it('rejects and keeps jQuery-style .fail() for compatibility', async () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    respondWith(failure);

    const promise = IITC.portal.details.request('FAILP');

    const failed = await new Promise((resolve) => {
      promise.fail(() => resolve(true));
    });
    expect(failed).to.be.true;
  });

  it('clears the queue after settling so a later call re-fetches', async () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    const post = respondWith(() => answer({ result: new Array(14).fill(0) }));

    await IITC.portal.details.request('REFETCH');
    await IITC.portal.details.request('REFETCH');

    expect(post.calledTwice).to.be.true;
  });
});
