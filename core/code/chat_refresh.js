/* global IITC -- eslint */

// Refreshes the chat at a regular interval, and soon after the map moves

// time of last refresh
let lastRefreshTime = 0;
// the timeout that starts the next refresh
let refreshTimeout;
// the pauses not resumed yet, one object for each pause
const pauses = new Set();

/**
 * Functions to call on each refresh
 * The chat adds its request on setup
 * An old way to pause the refresh: replace the list with an empty one, and put the list back later
 * Use {@link IITC.chat.pauseRefresh} instead
 *
 * @memberof IITC.chat
 * @type {Function[]}
 * @private
 */
IITC.chat._refreshFunctions = [];

/**
 * Sets a timeout for the next refresh of the chat
 * Ensures only one timeout is queued
 * Can use a delay in milliseconds
 * Especially useful if a little delay is required, for example when zooming
 *
 * @memberof IITC.chat
 * @param {number} [delay] - Optional delay in milliseconds for the next refresh
 */
IITC.chat.scheduleRefresh = function (delay) {
  if (refreshTimeout) clearTimeout(refreshTimeout);

  var t = 0;
  if (delay) {
    t = delay;
    // ensure the delay can't cause too fast a refresh if repeatedly used (e.g. lots of scrolling/zooming)
    let timeSinceLastRefresh = new Date().getTime() - lastRefreshTime;
    if (timeSinceLastRefresh < 0) timeSinceLastRefresh = 0; // in case of clock adjustments
    if (timeSinceLastRefresh < window.MINIMUM_OVERRIDE_REFRESH * 1000) {
      t = window.MINIMUM_OVERRIDE_REFRESH * 1000 - timeSinceLastRefresh;
    }
  } else {
    t = window.REFRESH * 1000;

    var adj = window.ZOOM_LEVEL_ADJ * (18 - window.map.getZoom());
    if (adj > 0) t += adj * 1000;
  }

  refreshTimeout = setTimeout(refresh, t);
};

/**
 * Pauses the refresh of the chat, for example while a plugin requests the chat itself
 * The timer keeps running, but it calls no refresh function until each pause is resumed
 *
 * @memberof IITC.chat
 * @returns {Function} A function that resumes this pause. Calls after the first one do nothing
 */
IITC.chat.pauseRefresh = () => {
  const pause = {};
  pauses.add(pause);
  return () => {
    pauses.delete(pause);
  };
};

/**
 * Stops the refresh of the chat until the next call of {@link IITC.chat.scheduleRefresh}
 *
 * @memberof IITC.chat
 * @private
 */
IITC.chat._stopRefresh = function () {
  if (refreshTimeout) clearTimeout(refreshTimeout);
};

// calls each function of the refresh, and schedules the next refresh
const refresh = function () {
  IITC.chat.scheduleRefresh();

  if (IITC.idle.isIdle()) return;

  if (pauses.size > 0) return;

  lastRefreshTime = new Date().getTime();

  $.each(IITC.chat._refreshFunctions, function (ind, f) {
    f();
  });
};

/**
 * Starts the refresh of the chat, and refreshes it soon after the map moves
 * or the user is active again after idle mode
 *
 * @memberof IITC.chat
 * @private
 */
IITC.chat._setupRefresh = function () {
  window.map.on('movestart', () => {
    IITC.comm._abortRequests();
    IITC.chat._stopRefresh();
  });
  window.map.on('moveend', () => IITC.chat.scheduleRefresh(window.ON_MOVE_REFRESH * 1000));

  IITC.hooks.on('idleResume', () => {
    IITC.chat.scheduleRefresh(window.ON_MOVE_REFRESH * 1000);
  });

  // start the refresh with a small delay, so the first chat request happens quickly
  // the delay also merges it with the refresh after the map loads and fires moveend
  IITC.chat.scheduleRefresh(window.ON_MOVE_REFRESH * 1000);
};
