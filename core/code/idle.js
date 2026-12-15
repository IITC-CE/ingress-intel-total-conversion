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

// seconds since the last user activity
const idleSeconds = () => Math.floor((performance.now() - lastActivity) / 1000);

// tells if the user is idle now, without side effects
// a hidden page has a limit of REFRESH seconds or less
const idleNow = () => {
  if (idleForced) return true;
  const limit = document.hidden ? Math.min(window.MAX_IDLE_TIME, window.REFRESH) : window.MAX_IDLE_TIME;
  return performance.now() - lastActivity >= limit * 1000;
};

/**
 * Resets the idle timer. IITC calls it on each user activity.
 *
 * @memberof IITC.idle
 */
IITC.idle.reset = () => {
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
IITC.idle.enter = () => {
  const wasIdle = IITC.idle.isIdle();

  idleForced = true;
  idleSeen = true;

  if (!wasIdle && IITC.idle.isIdle()) {
    log.debug('idle: entering idle mode on request');
  }
};

/**
 * Checks if the user is currently idle.
 *
 * @memberof IITC.idle
 * @returns {boolean} True if the user is idle, false otherwise.
 */
IITC.idle.isIdle = () => {
  const idle = idleNow();
  if (idle && !idleSeen) {
    idleSeen = true;
    log.debug(`idle: entering idle mode, no activity for ${idleSeconds()} s`);
  }
  return idle;
};

// window.idleTime gives the seconds since the last user activity
// the Android app writes 0 to reset the timer
Object.defineProperty(window, 'idleTime', {
  get: idleSeconds,
  set(value) {
    if (value === 0) {
      IITC.idle.reset();
    } else {
      lastActivity = performance.now() - value * 1000;
    }
  },
  configurable: true,
});

// some browsers send mousemove when the mouse does not move
// thus only a move of more than 3 pixels resets the idle timer
let lastMouseX = -1;
let lastMouseY = -1;
const onMouseMove = (e) => {
  const dX = lastMouseX - e.clientX;
  const dY = lastMouseY - e.clientY;
  if (dX * dX + dY * dY > 3 * 3) {
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    IITC.idle.reset();
  }
};

/**
 * Initializes the idle handling setup, attaching necessary event listeners.
 *
 * @memberof IITC.idle
 * @private
 */
IITC.idle._setup = () => {
  document.body.addEventListener('keydown', () => IITC.idle.reset());
  document.body.addEventListener('mousemove', onMouseMove);

  // leave idle mode as soon as the page is visible again
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) IITC.idle.reset();
  });
};

IITC.registerLegacyAliases(IITC.idle, {
  idleReset: 'reset',
  idleSet: 'enter',
  setupIdle: '_setup',
  isIdle: 'isIdle',
});
