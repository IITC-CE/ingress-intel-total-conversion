/* global IITC -- eslint */

/**
 * Loads the inventory of the player and keeps the latest copy for all plugins
 *
 * The Intel API gives the inventory only to C.O.R.E. subscribers.
 * The server answers with an empty list when it gets inventory requests too often.
 * IITC thus sends an inventory request at most once in five minutes.
 * The items are the entries of the response as the server sends them.
 * Each call gets its own copy of the items, so a plugin can change its copy.
 *
 * The deprecated `window.postAjax` also uses this cache
 * for `getInventory` with `{ lastQueryTimestamp: 0 }` and for `getHasActiveSubscription`.
 *
 * @memberof IITC
 * @namespace inventory
 */
IITC.inventory = {};

// the shortest time between two inventory requests, in milliseconds
const MIN_INTERVAL = 5 * 60 * 1000;

// the latest answer with items: { status, statusText, responseText, time, isEmpty }
let cached = null;
// the latest answer to an inventory request, also one with no items
let latest = null;
// the inventory request in progress
let loading = null;
// the subscription request, or its answer
let subscription = null;

/**
 * The error an inventory request rejects with, when the request itself does not fail
 *
 * @memberof IITC.inventory
 */
IITC.inventory.InventoryError = class InventoryError extends Error {
  /**
   * @param {string} reason - Why there is no inventory:
   *   'noSubscription' (the player has no C.O.R.E. subscription),
   *   'rateLimited' (IITC has no inventory yet, and the server answered with no items
   *   or IITC did not send the request so soon after the previous one)
   *   or 'badResponse' (the response has no list of items)
   */
  constructor(reason) {
    super(`No inventory: ${reason}`);
    this.name = 'InventoryError';
    this.reason = reason;
  }
};

/**
 * Tells whether the player has a C.O.R.E. subscription
 * The first answer is kept until IITC reloads
 *
 * @memberof IITC.inventory
 * @returns {Promise<boolean>} Rejects with {@link IITC.requests.RequestError} when the request fails
 */
IITC.inventory.hasSubscription = async () => {
  const response = await requestSubscription();
  return response.data?.result === true;
};

/**
 * Gives the inventory of the player
 *
 * It gives the latest copy when that copy is younger than maxAge.
 * Otherwise it checks the subscription and sends a new request, unless the previous answer came less than five minutes ago.
 * In that case, and when the server answers with no items, it gives the latest copy, however old.
 * Calls made while a request is in progress get the result of that request.
 *
 * @memberof IITC.inventory
 * @param {Object} [options]
 * @param {number} [options.maxAge=300000] - The age of a copy that is still good enough, in milliseconds
 * @returns {Promise<{items: Array, time: number}>} The items, and the time IITC got them, in milliseconds since the epoch.
 *   Rejects with {@link IITC.inventory.InventoryError} or {@link IITC.requests.RequestError}
 */
IITC.inventory.get = async ({ maxAge = MIN_INTERVAL } = {}) => {
  if (!loading && cached && Date.now() - cached.time <= maxAge) return IITC.inventory.getCached();

  if (!(await IITC.inventory.hasSubscription())) {
    throw new IITC.inventory.InventoryError('noSubscription');
  }

  // a request can end while the subscription request is in progress, so check after it
  // there is no await from here to the request
  if (!loading && isTooSoon()) {
    if (cached) return IITC.inventory.getCached();
    throw new IITC.inventory.InventoryError('rateLimited');
  }

  const response = await requestInventory();
  if (!Array.isArray(response.data?.result)) throw new IITC.inventory.InventoryError('badResponse');
  if (!cached) throw new IITC.inventory.InventoryError('rateLimited');
  return IITC.inventory.getCached();
};

/**
 * Gives the latest inventory without a request
 *
 * @memberof IITC.inventory
 * @returns {{items: Array, time: number}|null} A copy of the latest inventory, or null when IITC has none yet
 */
IITC.inventory.getCached = () => {
  if (!cached) return null;
  return { items: parse(cached).result, time: cached.time };
};

/**
 * Answers an inventory request of `window.postAjax` from the cache
 *
 * For `getInventory`, it sends no request less than five minutes after the previous answer.
 * It then answers with the latest answer, or with the latest inventory when that answer has an empty list.
 * It does not ask for the subscription first.
 *
 * @memberof IITC.inventory
 * @private
 * @param {string} action - The last part of the URL, after `/r/`
 * @param {Object} data - The data of the request
 * @param {Object} [options]
 * @param {AbortSignal} [options.signal] - Aborts the request for this call only
 * @returns {Promise<{data: Object, status: number, statusText: string, responseText: string}>|null}
 *   The answer, as {@link IITC.requests._postWithResponse} gives it, with a copy of the data.
 *   Null for other requests
 */
IITC.inventory._postWithResponse = (action, data, { signal } = {}) => {
  if (action === 'getHasActiveSubscription') {
    return withSignal(requestSubscription(), signal).then(copy);
  }

  const isFullInventory = action === 'getInventory' && data?.lastQueryTimestamp === 0 && Object.keys(data).length === 1;
  if (!isFullInventory) return null;

  const request = loading || !isTooSoon() ? requestInventory() : Promise.resolve();
  // an empty list means the server limits the requests, so the latest inventory is better
  return withSignal(request, signal).then(() => copy(latest.isEmpty && cached ? cached : latest));
};

// tells whether the previous inventory answer came less than five minutes ago
const isTooSoon = () => latest !== null && Date.now() - latest.time < MIN_INTERVAL;

// sends the subscription request
// calls made while it is in progress, and later calls, share it
const requestSubscription = () => {
  subscription ??= IITC.requests._postWithResponse('getHasActiveSubscription', {}).catch((error) => {
    // a failed request is sent again next time
    subscription = null;
    throw error;
  });
  return subscription;
};

// sends the inventory request, keeps the answer and tells the plugins about a new inventory
// calls made while it is in progress share it
const requestInventory = () => {
  loading ??= IITC.requests
    ._postWithResponse('getInventory', { lastQueryTimestamp: 0 })
    .then((response) => {
      // an inventory is never empty in practice
      // the server sends an empty list when it limits the requests
      const items = response.data?.result;
      const isEmpty = Array.isArray(items) && items.length === 0;
      const { status, statusText, responseText } = response;
      latest = { status, statusText, responseText, time: Date.now(), isEmpty };

      if (Array.isArray(items) && !isEmpty) {
        cached = latest;
        IITC.hooks.fire('inventoryLoaded');
      }
      return response;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
};

// reads the data of an answer again, so each call gets its own copy
const parse = (answer) => (answer.responseText ? JSON.parse(answer.responseText) : undefined);

// makes an answer of IITC.requests._postWithResponse with a copy of the data
const copy = (answer) => {
  const { status, statusText, responseText } = answer;
  return { data: parse(answer), status, statusText, responseText };
};

// gives the result of a shared request, or rejects when the signal aborts this call
const withSignal = (promise, signal) => {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(new IITC.requests.RequestError('abort'));
    signal.addEventListener('abort', abort);
    // the handlers go on the shared request first, so its failure is always handled
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
  });
};
