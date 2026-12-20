/* global IITC -- eslint */

/**
 * Sends requests to the Intel API and tracks the active ones
 *
 * @memberof IITC
 * @namespace requests
 */
IITC.requests = {};

/**
 * Requests sent and not finished yet
 *
 * @memberof IITC.requests
 * @type {Array<{abort: Function}>}
 * @private
 */
IITC.requests._active = [];

/**
 * Number of the failed requests
 *
 * @memberof IITC.requests
 * @type {number}
 * @private
 */
IITC.requests._failedCount = 0;

/**
 * Time of the latest failed request, in milliseconds since the epoch
 *
 * @memberof IITC.requests
 * @type {number|undefined}
 * @private
 */
IITC.requests._latestFailureTime = undefined;

/**
 * True while a prompt blocks all requests
 *
 * @memberof IITC.requests
 * @type {boolean}
 * @private
 */
IITC.requests._blocked = false;

// the failure count clears when no request fails for this time, in milliseconds
const FAILURE_COUNT_LIFETIME = 60 * 1000;
let clearFailuresTimeout;

/**
 * Counts a failed request
 * The count clears when no request fails for a minute
 *
 * @memberof IITC.requests
 * @private
 */
IITC.requests._countFailure = () => {
  IITC.requests._failedCount++;
  IITC.requests._latestFailureTime = Date.now();

  clearTimeout(clearFailuresTimeout);
  clearFailuresTimeout = setTimeout(() => {
    IITC.requests._failedCount = 0;
    IITC.requests._latestFailureTime = undefined;
    IITC.statusbar.map.update();
  }, FAILURE_COUNT_LIFETIME);
};

/**
 * The error a request rejects with
 *
 * @memberof IITC.requests
 */
IITC.requests.RequestError = class RequestError extends Error {
  /**
   * @param {string} reason - Why the request failed:
   *   'error' (an HTTP or network error), 'abort', 'parsererror' (the response is not JSON),
   *   'out of date' (the server does not accept the version of the Intel site) or 'blocked' (a prompt blocks all requests)
   * @param {Object} [response] - The status, statusText and responseText of the response
   * @param {*} [cause] - The error that made the request fail
   */
  constructor(reason, response = {}, cause) {
    super(`Request failed: ${reason}`);
    this.name = 'RequestError';
    this.reason = reason;
    this.status = response.status ?? 0;
    this.statusText = response.statusText ?? '';
    this.responseText = response.responseText ?? '';
    // set here, as Chrome before 93 ignores the cause option of Error
    this.cause = cause;
  }
};

/**
 * Sends a request to the Intel API
 *
 * @memberof IITC.requests
 * @param {string} action - The last part of the URL, after `/r/`
 * @param {Object} data - The data to send as JSON. The version of the Intel site is added to it
 * @param {Object} [options]
 * @param {AbortSignal} [options.signal] - Aborts the request
 * @returns {Promise<Object>} The response. Rejects with {@link IITC.requests.RequestError},
 *   or with the error that stops the request from being built
 */
IITC.requests.post = async (action, data, options) => {
  const response = await IITC.requests._postWithResponse(action, data, options);
  return response.data;
};

/**
 * Sends a request to the Intel API, as {@link IITC.requests.post} does
 *
 * @memberof IITC.requests
 * @private
 * @param {string} action - The last part of the URL, after `/r/`
 * @param {Object} data - The data to send as JSON
 * @param {Object} [options]
 * @param {AbortSignal} [options.signal] - Aborts the request
 * @returns {Promise<{data: Object, status: number, statusText: string, responseText: string}>}
 *   The response data, and the status, the status text and the text of the response
 */
IITC.requests._postWithResponse = async (action, data, { signal } = {}) => {
  // a prompt blocks all requests while it is open
  if (IITC.requests._blocked) {
    IITC.requests._countFailure();

    // reject later: a handler that sends the request again at once does not loop
    return new Promise((resolve, reject) => {
      setTimeout(() => reject(new IITC.requests.RequestError('blocked')), 10);
    });
  }

  // an error here rejects the promise, before the request is added to the active requests
  const body = JSON.stringify({ ...data, v: IITC.requests._stockParams.CURRENT_VERSION });
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-CSRFToken': window.readCookie('csrftoken'),
  };

  const controller = new AbortController();
  // the entry in the active requests, so that IITC.requests._abortAll can abort the request
  const request = { abort: () => controller.abort() };
  const abort = () => {
    controller.abort();
  };

  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort);
  IITC.requests._add(request);

  return send(action, { method: 'POST', headers, body, signal: controller.signal })
    .catch((error) => {
      if (error.reason === 'parsererror') IITC.requests._showPrompt('loggedOut');
      if (error.reason === 'out of date') IITC.requests._showPrompt('outOfDate');

      // an aborted request did not fail
      if (error.reason !== 'abort') IITC.requests._countFailure();

      throw error;
    })
    .finally(() => {
      IITC.requests._remove(request);
      signal?.removeEventListener('abort', abort);
    });
};

// sends a request, and rejects with a RequestError for each way the request can fail
const send = async (action, options) => {
  let response;
  let responseText;
  try {
    response = await fetch(`/r/${action}`, options);
    responseText = await response.text();
  } catch (error) {
    // the request was aborted, or the network failed
    // no status then, even if the response started
    throw new IITC.requests.RequestError(error.name === 'AbortError' ? 'abort' : 'error', {}, error);
  }

  const { status, statusText } = response;
  if (!response.ok) {
    throw new IITC.requests.RequestError('error', { status, statusText, responseText });
  }

  // no content: no data, and no error
  if (status === 204) return { data: undefined, status, statusText, responseText };

  let json;
  try {
    json = JSON.parse(responseText);
  } catch (error) {
    throw new IITC.requests.RequestError('parsererror', { status, statusText, responseText }, error);
  }

  // the server can answer with HTTP success and an error in the JSON
  if (json?.error === 'out of date') {
    throw new IITC.requests.RequestError('out of date', { status, statusText, responseText });
  }

  return { data: json, status, statusText, responseText };
};

// the prompts that block all requests while they are open, by their reason
const prompts = {
  outOfDate: {
    title: 'Reload IITC',
    html:
      '<p>IITC is using an outdated version code. This will happen when Niantic updates the standard intel site.</p>' +
      '<p>You need to reload the page to get the updated changes.</p>' +
      '<p>If you have just reloaded the page, then an old version of the standard site script is cached somewhere.' +
      'In this case, try clearing your cache, or waiting 15-30 minutes for the stale data to expire.</p>',
  },
  loggedOut: {
    title: 'Log into Intel',
    html:
      '<p>You appear to be logged out of Intel.</p>' +
      '<p>You need to reload the page OR log in using' +
      ' <a href="/" target="_blank">tab/window</a>.</p>' +
      '<p>Dismiss this dialog if you have logged back in,' +
      ' or you think this was a transient issue.</p>',
  },
};

/**
 * Displays a dialog that asks the user to reload the page. Blocks all requests while the dialog is open
 *
 * @memberof IITC.requests
 * @private
 * @param {'outOfDate'|'loggedOut'} reason - The version IITC sends is out of date, or the user appears to be logged out
 */
IITC.requests._showPrompt = (reason) => {
  // one prompt at a time
  if (IITC.requests._blocked) return;
  IITC.requests._blocked = true;

  window.dialog({
    ...prompts[reason],
    buttons: {
      RELOAD: () => {
        if (window.isApp && window.app.reloadIITC) {
          window.app.reloadIITC();
        } else {
          window.location.reload();
        }
      },
    },
    close: () => {
      IITC.requests._blocked = false;
    },
  });
};

/**
 * Adds a request to the active requests and updates the status bar
 *
 * @memberof IITC.requests
 * @private
 * @param {{abort: Function}} request - The request
 */
IITC.requests._add = (request) => {
  IITC.requests._active.push(request);
  IITC.statusbar.map.update();
};

/**
 * Removes a request from the active requests and updates the status bar
 *
 * @memberof IITC.requests
 * @private
 * @param {{abort: Function}} request - The request
 */
IITC.requests._remove = (request) => {
  const index = IITC.requests._active.indexOf(request);
  if (index !== -1) IITC.requests._active.splice(index, 1);
  IITC.statusbar.map.update();
};

/**
 * Aborts all active requests, clears the failure count and updates the status bar
 *
 * @memberof IITC.requests
 * @private
 */
IITC.requests._abortAll = () => {
  // an entry can leave the list while it is aborted, thus iterate over a copy
  for (const request of IITC.requests._active.slice()) request?.abort();

  IITC.requests._active = [];
  IITC.requests._failedCount = 0;

  IITC.statusbar.map.update();
};

IITC.registerLegacyAliases(IITC.requests, {
  activeRequests: '_active',
  failedRequestCount: '_failedCount',
  latestFailedRequestTime: '_latestFailureTime',
  blockOutOfDateRequests: '_blocked',
});
