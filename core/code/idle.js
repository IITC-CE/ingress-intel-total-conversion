/* global IITC, log -- eslint */

/**
 * Handles the idle state of the user.
 *
 * @memberof IITC
 * @namespace idle
 */
IITC.idle = {};

// time of the last user activity
// performance.now() ignores changes to the system clock
let lastActivity = performance.now();
// true from the time isIdle first finds the user idle until the next reset
// a module that finds the user idle stops its work until reset fires the idleResume hook
// reset uses this flag and not only the time: when a hidden page becomes visible, the limit increases
let idleSeen = false;
// enter makes the user idle at once, until the next reset
let idleForced = false;

// tells if the user is idle now, without side effects
// a hidden page has a limit of REFRESH seconds or less
const idleNow = () => {
  if (idleForced) return true;
  const hidden = document.hidden || document.webkitHidden || document.mozHidden || document.msHidden || false;
  const limit = hidden ? Math.min(window.MAX_IDLE_TIME, window.REFRESH) : window.MAX_IDLE_TIME;
  return performance.now() - lastActivity >= limit * 1000;
};

/**
 * Resets the idle timer. IITC calls it on each user activity.
 *
 * @memberof IITC.idle
 */
IITC.idle.reset = function () {
  const wasIdle = idleSeen || idleNow();
  // set the user active before the idleResume hook runs
  // thus its handlers do not find the user idle, and a reset in them does not run them again
  lastActivity = performance.now();
  idleSeen = false;
  idleForced = false;

  // update immediately when the user comes back
  if (wasIdle) {
    log.debug('idle: leaving idle mode');
    IITC.hooks.fire('idleResume');
  }
};

/**
 * Sets the idle state immediately, regardless of the actual idle time.
 *
 * @memberof IITC.idle
 */
IITC.idle.enter = function () {
  var wasIdle = IITC.idle.isIdle();

  idleForced = true;
  idleSeen = true;

  if (!wasIdle && IITC.idle.isIdle()) {
    log.debug('idle: entering idle mode on request');
  }
};

// only reset idle on mouse move where the coordinates are actually different.
// some browsers send the event when not moving!
var _lastMouseX = -1,
  _lastMouseY = -1;
var idleMouseMove = function (e) {
  var dX = _lastMouseX - e.clientX;
  var dY = _lastMouseY - e.clientY;
  var deltaSquared = dX * dX + dY * dY;
  // only treat movements over 3 pixels as enough to reset us
  if (deltaSquared > 3 * 3) {
    _lastMouseX = e.clientX;
    _lastMouseY = e.clientY;
    IITC.idle.reset();
  }
};

/**
 * Initializes the idle handling setup, attaching necessary event listeners.
 *
 * @memberof IITC.idle
 * @private
 */
IITC.idle._setup = function () {
  $('body').on('keypress', IITC.idle.reset);
  $('body').on('mousemove', idleMouseMove);

  // leave idle mode as soon as the page is visible again
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) IITC.idle.reset();
  });
};

/**
 * Checks if the user is currently idle.
 *
 * @memberof IITC.idle
 * @returns {boolean} True if the user is idle, false otherwise.
 */
IITC.idle.isIdle = function () {
  const idle = idleNow();
  if (idle && !idleSeen) {
    idleSeen = true;
    const seconds = Math.floor((performance.now() - lastActivity) / 1000);
    log.debug(`idle: entering idle mode, no activity for ${seconds} s`);
  }
  return idle;
};

// seconds since the last user activity
// the Android app writes 0 to reset the timer
Object.defineProperty(window, 'idleTime', {
  get: function () {
    return Math.floor((performance.now() - lastActivity) / 1000);
  },
  set: function (value) {
    if (value === 0) {
      IITC.idle.reset();
    } else {
      lastActivity = performance.now() - value * 1000;
    }
  },
  configurable: true,
});

IITC.registerLegacyAliases(IITC.idle, {
  idleReset: 'reset',
  idleSet: 'enter',
  setupIdle: '_setup',
  isIdle: 'isIdle',
});
