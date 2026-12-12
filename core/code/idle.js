/* global IITC, log -- eslint */

/**
 * Handles the idle state of the user.
 *
 * @memberof IITC
 * @namespace idle
 */
IITC.idle = {};

/**
 * Total time of user inactivity in seconds.
 *
 * @memberof IITC.idle
 * @type {number}
 */
IITC.idle.time = 0;
IITC.idle._timeLimit = window.MAX_IDLE_TIME;

var IDLE_POLL_TIME = 10;

var idlePoll = function () {
  var wasIdle = IITC.idle.isIdle();
  IITC.idle.time += IDLE_POLL_TIME;

  var hidden = document.hidden || document.webkitHidden || document.mozHidden || document.msHidden || false;
  if (hidden) {
    IITC.idle._timeLimit = window.REFRESH; // set a small time limit before entering idle mode
  }
  if (!wasIdle && IITC.idle.isIdle()) {
    log.debug('idlePoll: entering idle mode');
  }
};

setInterval(idlePoll, IDLE_POLL_TIME * 1000);

/**
 * Resets the idle timer. This function is called when the user becomes active after being idle.
 *
 * @memberof IITC.idle
 */
IITC.idle.reset = function () {
  // update immediately when the user comes back
  if (IITC.idle.isIdle()) {
    log.debug('idleReset: leaving idle mode');
    IITC.idle.time = 0;
    $.each(IITC.idle._onResumeFunctions, function (ind, f) {
      f();
    });
  }
  IITC.idle.time = 0;
  IITC.idle._timeLimit = window.MAX_IDLE_TIME;
};

/**
 * Sets the idle state immediately, regardless of the actual idle time.
 *
 * @memberof IITC.idle
 */
IITC.idle.set = function () {
  var wasIdle = IITC.idle.isIdle();

  IITC.idle._timeLimit = 0; // a zero time here will cause idle to start immediately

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

  // a hidden page goes idle within REFRESH seconds, so resume as soon as it is visible again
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
  return IITC.idle.time >= IITC.idle._timeLimit;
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

// the Android app resets the timer by assigning 0
Object.defineProperty(window, 'idleTime', {
  get: function () {
    return IITC.idle.time;
  },
  set: function (value) {
    if (value === 0) {
      IITC.idle.reset();
    } else {
      IITC.idle.time = value;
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
