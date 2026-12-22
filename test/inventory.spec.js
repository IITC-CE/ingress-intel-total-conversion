import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, setImmediate */
/* eslint-disable no-unused-expressions */

const MINUTE = 60 * 1000;

// each test loads the module again, so it starts with no inventory and no subscription
let loads = 0;
const loadModule = () => import(`../core/code/inventory.js?test=${++loads}`);

// a request of IITC.requests._postWithResponse that the test answers
const pending = [];
const fakePost = (action, data) =>
  new Promise((resolve, reject) => {
    pending.push({ action, data, resolve, reject });
  });

// runs the promise callbacks that are due
const flush = () => new Promise((resolve) => setImmediate(resolve));

// answers the oldest request that is not answered yet
const answer = async (data) => {
  const responseText = JSON.stringify(data);
  pending.shift().resolve({ data, status: 200, statusText: 'OK', responseText });
  await flush();
};

// gets the inventory, and keeps how it ends: { value } or { error }
const get = (options) => {
  const result = {};
  IITC.inventory.get(options).then(
    (value) => (result.value = value),
    (error) => (result.error = error)
  );
  return result;
};

const ITEMS = [['guid1', '1700000000000', { resource: { resourceType: 'PORTAL_LINK_KEY' } }]];

describe('IITC.inventory', () => {
  let requests;
  let post;
  let now;

  beforeEach(async () => {
    requests = IITC.requests;
    pending.length = 0;
    post = sinon.stub().callsFake(fakePost);
    IITC.requests = { _postWithResponse: post };
    now = 1000000;
    sinon.stub(Date, 'now').callsFake(() => now);
    await loadModule();
  });

  afterEach(() => {
    IITC.requests = requests;
    sinon.restore();
  });

  // loads an inventory and gives the result of get
  const loadInventory = async (items = ITEMS) => {
    const result = get();
    await answer({ result: true });
    await answer({ result: items });
    return result;
  };

  describe('hasSubscription', () => {
    it('asks the server and tells the answer', async () => {
      const result = {};
      IITC.inventory.hasSubscription().then((value) => (result.value = value));
      expect(post.calledOnceWith('getHasActiveSubscription', {})).to.be.true;

      await answer({ result: true });
      expect(result.value).to.be.true;
    });

    it('tells false for an answer that is not true', async () => {
      const result = {};
      IITC.inventory.hasSubscription().then((value) => (result.value = value));

      await answer({ result: 'yes' });
      expect(result.value).to.be.false;
    });

    it('asks again after a failed request', async () => {
      const result = {};
      IITC.inventory.hasSubscription().catch((error) => (result.error = error));
      pending.shift().reject(new Error('network'));
      await flush();
      expect(result.error.message).to.equal('network');

      IITC.inventory.hasSubscription();
      expect(post.calledTwice).to.be.true;
    });
  });

  describe('get', () => {
    it('sends the inventory request after the subscription request', async () => {
      const result = get();
      await flush();
      expect(post.firstCall.args[0]).to.equal('getHasActiveSubscription');
      expect(post.calledOnce).to.be.true;

      await answer({ result: true });
      expect(post.secondCall.args.slice(0, 2)).to.deep.equal(['getInventory', { lastQueryTimestamp: 0 }]);

      await answer({ result: ITEMS });
      expect(result.value).to.deep.equal({ items: ITEMS, time: now });
    });

    it('tells the plugins about a new inventory', async () => {
      const loaded = sinon.spy();
      IITC.hooks.on('inventoryLoaded', loaded);
      try {
        await loadInventory();
        expect(loaded.calledOnce).to.be.true;
      } finally {
        IITC.hooks.off('inventoryLoaded', loaded);
      }
    });

    it('gives each call its own copy of the items', async () => {
      const first = get();
      const second = get();
      await answer({ result: true });
      await answer({ result: ITEMS });

      expect(second.value).to.deep.equal(first.value);
      first.value.items[0][2].resource.count = 1;
      expect(second.value.items[0][2].resource).to.not.have.property('count');
      expect(IITC.inventory.getCached().items).to.deep.equal(ITEMS);
    });

    it('has no cached inventory before the first answer', () => {
      expect(IITC.inventory.getCached()).to.be.null;
    });

    it('rejects without the inventory request when the player has no subscription', async () => {
      const result = get();
      await flush();
      await answer({ result: false });

      expect(result.error.reason).to.equal('noSubscription');
      expect(post.calledOnce).to.be.true;
    });

    it('gives calls made during a request the result of that request', async () => {
      get();
      await flush();
      await answer({ result: true });
      const second = get();
      await answer({ result: ITEMS });

      expect(post.calledTwice).to.be.true;
      expect(second.value.items).to.deep.equal(ITEMS);
    });

    it('gives the cached inventory while it is younger than maxAge', async () => {
      const first = await loadInventory();
      now += 6 * MINUTE;

      const second = get({ maxAge: 10 * MINUTE });
      await flush();
      expect(second.value).to.deep.equal(first.value);
      expect(post.calledTwice).to.be.true;
    });

    it('sends a new request when the cached inventory is older than maxAge', async () => {
      await loadInventory();
      now += 6 * MINUTE;

      const result = get();
      await flush();
      // the subscription is kept, so only the inventory request goes out
      expect(post.thirdCall.args[0]).to.equal('getInventory');

      const newItems = [...ITEMS, ['guid2', '1700000000001', {}]];
      await answer({ result: newItems });
      expect(result.value).to.deep.equal({ items: newItems, time: now });
    });

    it('gives the cached inventory for a smaller maxAge within five minutes of the previous answer', async () => {
      const first = await loadInventory();
      now += 1 * MINUTE;

      const second = get({ maxAge: 0 });
      await flush();
      expect(second.value).to.deep.equal(first.value);
      expect(post.calledTwice).to.be.true;
    });

    it('gives the previous inventory when the server answers with no items', async () => {
      const first = await loadInventory();
      now += 6 * MINUTE;

      const second = get();
      await flush();
      await answer({ result: [] });

      expect(second.value).to.deep.equal(first.value);
    });

    it('rejects an empty answer as rate limited, and waits five minutes before it sends a new request', async () => {
      const first = await loadInventory([]);
      expect(first.error.reason).to.equal('rateLimited');

      now += 4 * MINUTE;
      const second = get();
      await flush();
      expect(second.error.reason).to.equal('rateLimited');
      expect(post.calledTwice).to.be.true;

      now += 1 * MINUTE;
      get();
      await flush();
      expect(post.calledThrice).to.be.true;
    });

    it('rejects a response with no list of items', async () => {
      const result = get();
      await flush();
      await answer({ result: true });
      await answer({ error: 'something' });
      expect(result.error.reason).to.equal('badResponse');
    });

    it('passes on a failed request and sends the request again at the next call', async () => {
      const first = get();
      await flush();
      await answer({ result: true });
      const error = new Error('network');
      pending.shift().reject(error);
      await flush();
      expect(first.error).to.equal(error);

      get();
      await flush();
      expect(post.thirdCall.args[0]).to.equal('getInventory');
    });
  });
});
