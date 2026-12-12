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
// a module that finds the user idle stops its work until reset runs the resume functions
// reset uses this flag and not only the time: when a hidden page becomes visible, the limit increases
let idleSeen = false;

IITC.idle._timeLimit = window.MAX_IDLE_TIME;

// tells if the user is idle now, without side effects
// a hidden page has a limit of REFRESH seconds or less
const idleNow = () => {
  const hidden = document.hidden || document.webkitHidden || document.mozHidden || document.msHidden || false;
  const limit = hidden ? Math.min(IITC.idle._timeLimit, window.REFRESH) : IITC.idle._timeLimit;
  return performance.now() - lastActivity >= limit * 1000;
};

/**
 * Resets the idle timer. IITC calls it on each user activity.
 *
 * @memberof IITC.idle
 */
IITC.idle.reset = function () {
  const wasIdle = idleSeen || idleNow();
  // set the user active before the resume functions run
  // thus they do not find the user idle, and a reset or an error in them does not run them again
  lastActivity = performance.now();
  idleSeen = false;
  IITC.idle._timeLimit = window.MAX_IDLE_TIME;

  // update immediately when the user comes back
  if (wasIdle) {
    log.debug('idleReset: leaving idle mode');
    $.each(IITC.idle._onResumeFunctions, function (ind, f) {
      f();
    });
  }
};

/**
 * Sets the idle state immediately, regardless of the actual idle time.
 *
 * @memberof IITC.idle
 */
IITC.idle.set = function () {
  var wasIdle = IITC.idle.isIdle();

  IITC.idle._timeLimit = 0; // a zero time here will cause idle to start immediately
  idleSeen = true;

  if (!wasIdle && IITC.idle.isIdle()) {
    log.debug('idleSet: entering idle mode');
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
 */
IITC.idle.setup = function () {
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
    log.debug('isIdle: entering idle mode');
  }
  return idle;
};

IITC.idle._onResumeFunctions = [];

/**
 * Registers a function to be called when the user resumes from being idle.
 *
 * @memberof IITC.idle
 * @param {Function} f The function to be executed on resume.
 */
IITC.idle.addResumeFunction = function (f) {
  IITC.idle._onResumeFunctions.push(f);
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
  _idleTimeLimit: '_timeLimit',
  idleReset: 'reset',
  idleSet: 'set',
  setupIdle: 'setup',
  isIdle: 'isIdle',
  _onResumeFunctions: '_onResumeFunctions',
  addResumeFunction: 'addResumeFunction',
});
