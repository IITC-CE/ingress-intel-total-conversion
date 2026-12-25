/* global IITC, L -- eslint */

/**
 * @file This file contains functions that are not use by IITC itself
 * and won't most likely not receive any updated
 * @module _deprecated
 */

/**
 * Calculates the potential AP gain for capturing or destroying a portal, based on the number of resonators,
 * links, and fields. It does not account for AP gained from resonator upgrades or mod deployment.
 *
 * @deprecated
 * @function portalApGainMaths
 * @param {number} resCount - The number of resonators on the portal.
 * @param {number} linkCount - The number of links connected to the portal.
 * @param {number} fieldCount - The number of fields using the portal as a vertex.
 * @returns {Object} An object containing detailed AP gain values for various actions such as deploying resonators,
 *                   destroying resonators, creating fields, destroying links, capturing the portal, and total
 *                   AP for destroying and capturing.
 */
window.portalApGainMaths = function (resCount, linkCount, fieldCount) {
  var deployAp = (8 - resCount) * window.DEPLOY_RESONATOR;
  if (resCount === 0) deployAp += window.CAPTURE_PORTAL;
  if (resCount !== 8) deployAp += window.COMPLETION_BONUS;
  // there could also be AP for upgrading existing resonators, and for deploying mods - but we don't have data for that
  var friendlyAp = deployAp;

  var destroyResoAp = resCount * window.DESTROY_RESONATOR;
  var destroyLinkAp = linkCount * window.DESTROY_LINK;
  var destroyFieldAp = fieldCount * window.DESTROY_FIELD;
  var captureAp = window.CAPTURE_PORTAL + 8 * window.DEPLOY_RESONATOR + window.COMPLETION_BONUS;
  var destroyAp = destroyResoAp + destroyLinkAp + destroyFieldAp;
  var enemyAp = destroyAp + captureAp;

  return {
    friendlyAp: friendlyAp,
    enemyAp: enemyAp,
    destroyAp: destroyAp,
    destroyResoAp: destroyResoAp,
    captureAp: captureAp,
  };
};

/**
 * Estimates the AP gain from a portal, based only on summary data from portals, links, and fields.
 * Not entirely accurate - but available for all portals on the screen
 *
 * @deprecated
 * @function getPortalApGain
 * @param {string} guid - The GUID of the portal.
 * @returns {Object|undefined} An object containing various AP gain values, or undefined if the portal is not found.
 */
window.getPortalApGain = function (guid) {
  var p = window.portals[guid];
  if (p) {
    var data = p.options.data;

    var linkCount = IITC.portal.getLinksCount(guid);
    var fieldCount = IITC.portal.getFieldsCount(guid);

    var result = window.portalApGainMaths(data.resCount, linkCount, fieldCount);
    return result;
  }

  return undefined;
};

/**
 * Calculates the potential level a player can upgrade a portal to.
 *
 * @deprecated
 * @function potentialPortalLevel
 * @param {Object} d - The portal detail object containing resonator and ownership information.
 * @returns {number} The potential level to which the player can upgrade the portal.
 */
window.potentialPortalLevel = function (d) {
  var current_level = IITC.portal.getLevel(d);
  var potential_level = current_level;

  if (window.PLAYER.team === d.team) {
    var resonators_on_portal = d.resonators;
    var resonator_levels = new Array();

    // figure out how many of each of these resonators can be placed by the player
    var player_resontators = new Array();
    for (var i = 1; i <= window.MAX_PORTAL_LEVEL; i++) {
      player_resontators[i] = i > window.PLAYER.level ? 0 : window.MAX_RESO_PER_PLAYER[i];
    }
    $.each(resonators_on_portal, function (ind, reso) {
      if (reso !== null && reso.owner === window.PLAYER.nickname) {
        player_resontators[reso.level]--;
      }
      resonator_levels.push(reso === null ? 0 : reso.level);
    });

    resonator_levels.sort(function (a, b) {
      return a - b;
    });

    // Max out portal
    var install_index = 0;
    for (var j = window.MAX_PORTAL_LEVEL; j >= 1; j--) {
      for (var install = player_resontators[j]; install > 0; install--) {
        if (resonator_levels[install_index] < j) {
          resonator_levels[install_index] = j;
          install_index++;
        }
      }
    }

    potential_level =
      resonator_levels.reduce(function (a, b) {
        return a + b;
      }) / 8;
  }
  return potential_level;
};

/**
 * Finds the latitude and longitude for a portal using all available data sources.
 * This includes the list of portals, cached portal details, and information from links and fields.
 *
 * @deprecated
 * @function findPortalLatLng
 * @param {string} guid - The GUID of the portal.
 * @returns {L.LatLng|undefined} The LatLng location of the portal, or undefined if not found.
 */
window.findPortalLatLng = function (guid) {
  if (window.portals[guid]) {
    return window.portals[guid].getLatLng();
  }

  // not found in portals - try the cached (and possibly stale) details - good enough for location
  var details = IITC.portal.details.get(guid);
  if (details) {
    return new L.LatLng(details.latE6 / 1e6, details.lngE6 / 1e6);
  }

  // now try searching through fields
  for (var fguid in window.fields) {
    var f = window.fields[fguid].options.data;

    for (var i in f.points) {
      if (f.points[i].guid === guid) {
        return new L.LatLng(f.points[i].latE6 / 1e6, f.points[i].lngE6 / 1e6);
      }
    }
  }

  // and finally search through links
  for (var lguid in window.links) {
    var l = window.links[lguid].options.data;
    if (l.oGuid === guid) {
      return new L.LatLng(l.oLatE6 / 1e6, l.oLngE6 / 1e6);
    }
    if (l.dGuid === guid) {
      return new L.LatLng(l.dLatE6 / 1e6, l.dLngE6 / 1e6);
    }
  }

  // no luck finding portal lat/lng
  return undefined;
};

// to be ovewritten in app.js
/**
 * Finds the latitude and longitude for a portal using all available data sources.
 * This includes the list of portals, cached portal details, and information from links and fields.
 *
 * @deprecated
 * @function androidCopy
 */
window.androidCopy = function () {
  return true; // i.e. execute other actions
};

/**
 * Given the entity detail data, returns the team the entity belongs to.
 * Uses TEAM_* enum values.
 *
 * @deprecated
 * @function getTeam
 * @param {Object} details - The details hash of an entity.
 * @returns {number} The team ID the entity belongs to.
 */
window.getTeam = function (details) {
  return IITC.utils.getTeamId(details.team);
};

/**
 * Renders the status bar. This function updates the status bar with information about the current
 * zoom level (portal levels and link lengths), map data loading progress, and any pending requests or failed requests.
 * It schedules the update to the next event loop to improve performance and ensure smoother rendering.
 *
 * @deprecated
 * @function renderUpdateStatus
 */
window.renderUpdateStatus = function () {
  return IITC.statusbar.map.update();
};

/**
 * Updates the mobile information bar with portal details when a portal is selected.
 * This function is hooked to the 'portalSelected' event and is specific to the smartphone layout.
 *
 * @deprecated
 * @function smartphoneInfo
 * @param {Object} selectedPortalData - The object containing details about the selected portal.
 */
window.smartphoneInfo = function (selectedPortalData) {
  return IITC.statusbar.portal.update(selectedPortalData);
};

/**
 * How much space to leave for scrollbars, in pixels, default 20.
 * @type {number}
 * @memberof config_options
 * @deprecated Use CSS variable `--hidden-scrollbar-width` instead
 */
Object.defineProperty(window, 'HIDDEN_SCROLLBAR_ASSUMED_WIDTH', {
  get: function () {
    return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--hidden-scrollbar-width'), 10);
  },
  set: function (value) {
    document.documentElement.style.setProperty('--hidden-scrollbar-width', value + 'px');
  },
  configurable: true,
});

/**
 * How wide should the sidebar be, in pixels, default 300.
 * @type {number}
 * @memberof config_options
 * @deprecated Use CSS variable `--sidebar-width` instead
 */
Object.defineProperty(window, 'SIDEBAR_WIDTH', {
  get: function () {
    return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'), 10);
  },
  set: function (value) {
    document.documentElement.style.setProperty('--sidebar-width', value + 'px');
  },
  configurable: true,
});

/**
 * Controls height of chat when chat is collapsed, in pixels, default 60.
 * @type {number}
 * @memberof config_options
 * @deprecated Use CSS variable `--chat-shrinked` instead
 */
Object.defineProperty(window, 'CHAT_SHRINKED', {
  get: function () {
    return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat-shrinked'), 10);
  },
  set: function (value) {
    document.documentElement.style.setProperty('--chat-shrinked', value + 'px');
  },
  configurable: true,
});

/**
 * Portal GUID if the original URL had it.
 * @type {string|null}
 * @memberof storage_variables
 * @deprecated use IITC.portal.selectWhenLoadedByLatLng(latLng: L.LatLng);
 */
window.urlPortal = null;

/**
 * Portal lng/lat if the orignial URL had it.
 * @type {object|null}
 * @memberof storage_variables
 * @deprecated use IITC.portal.selectWhenLoadedByGuid(guid: PortalGUID);
 */
window.urlPortalLL = null;

/**
 * Pushes a portal GUID and its position into a cache.
 *
 * @function
 * @name pushPortalGuidPositionCache
 * @param {string} guid - The GUID of the portal.
 * @param {number} latE6 - The latitude in E6 format.
 * @param {number} lngE6 - The longitude in E6 format.
 *
 * @deprecated GUIDs are no longer cached.
 */
window.pushPortalGuidPositionCache = function () {};

/**
 * Appends IITC's custom CSS styles to the `<head>` element.
 * Still called from `setupSidebar`, but it has no styles of its own left:
 * the layout it once computed in JS became CSS custom properties, and the last rules
 * styled `#largepreview`, an element gone since the portal image moved into a dialog.
 *
 * The empty array and its `join` are load-bearing: plugins inject rules by rewriting this
 * function around the array literal.
 *
 * @deprecated inject a `<style>` element directly instead of patching this function.
 */
window.setupStyles = function () {
  const styles = [].join('\n');
  if (!styles) return;

  $('head').append('<style>' + styles + '</style>');
};

/**
 * Saves data to a file with the given filename
 *
 * @deprecated use {@link IITC.utils.exportFile} instead
 * @function saveFile
 * @param {string|BlobPart|BlobPart[]} data - The data to be saved; the app takes only strings
 * @param {string} [filename] - The name of the file to save
 * @param {string} [dataType] - The MIME type of the file, used to filter file types in the app
 */
window.saveFile = (data, filename, dataType) => IITC.utils.exportFile(data, filename, dataType);

/**
 * Opens the options window on the 'About IITC' page
 *
 * @deprecated use `IITC.options.open('about')` instead
 * @function aboutIITC
 */
window.aboutIITC = () => IITC.options.open('about');

/**
 * Handles the response from the passcode redeeming API, the passcode taken from `jqXHR.passcode`
 *
 * @deprecated
 * @function handleRedeemResponse
 * @param {Object} data - The data returned by the API.
 * @param {string} textStatus - The status of the response.
 * @param {jqXHR} jqXHR - The jQuery wrapped XMLHttpRequest object.
 */
window.handleRedeemResponse = function (data, textStatus, jqXHR) {
  IITC.redeem._handleResponse(jqXHR.passcode, data);
};

/**
 * Decoder of the portal arrays, under its former name. Its `portal` is `IITC.portal.decode` itself:
 * assigning another function to it replaces the decoder IITC uses
 *
 * @deprecated use {@link IITC.portal.decode} instead
 * @namespace decodeArray
 */
window.decodeArray = {
  get portal() {
    return IITC.portal.decode;
  },
  set portal(decode) {
    IITC.portal.decode = decode;
  },

  /**
   * @deprecated use `IITC.portal.decode(a, 'summary')` instead
   * @memberof decodeArray
   */
  portalSummary: (a) => IITC.portal.decode(a, 'summary'),

  /**
   * @deprecated use `IITC.portal.decode(a, 'detailed')` instead
   * @memberof decodeArray
   */
  portalDetail: (a) => IITC.portal.decode(a, 'detailed'),
};

/**
 * Registers a function to be called when the user resumes from being idle.
 * Unlike a hook handler, the function does not stop the other handlers when it returns false
 *
 * @deprecated use `IITC.hooks.on('idleResume', callback)` instead
 * @function addResumeFunction
 * @param {Function} f - The function to be executed on resume
 */
window.addResumeFunction = (f) => {
  IITC.hooks.on('idleResume', () => {
    f();
  });
};

/**
 * Displays a dialog prompt to the user when the IITC version is out of date
 * Blocks all requests while the dialog is open
 *
 * @deprecated
 * @function outOfDateUserPrompt
 */
window.outOfDateUserPrompt = () => IITC.requests._showPrompt('outOfDate');

/**
 * Displays a dialog prompt to the user when they appear to be logged out
 * Blocks all requests while the dialog is open
 *
 * @deprecated
 * @function userLoggedOutPrompt
 */
window.userLoggedOutPrompt = () => IITC.requests._showPrompt('loggedOut');

/**
 * Tracks the active requests and keeps the functions of the chat refresh
 *
 * @deprecated
 * @namespace window.requests
 */
window.requests = {
  /**
   * @deprecated
   * @function window.requests.add
   * @param {jqXHR} ajax - The jQuery wrapped XMLHttpRequest object
   */
  add: (ajax) => IITC.requests._add(ajax),

  /**
   * @deprecated
   * @function window.requests.remove
   * @param {jqXHR} ajax - The jQuery wrapped XMLHttpRequest object
   */
  remove: (ajax) => IITC.requests._remove(ajax),

  /**
   * @deprecated
   * @function window.requests.abort
   */
  abort: () => IITC.requests._abortAll(),

  /**
   * Adds a function to call on each refresh of the chat
   *
   * @deprecated
   * @function window.requests.addRefreshFunction
   * @param {Function} f - The function to add
   */
  addRefreshFunction: (f) => {
    IITC.chat._refreshFunctions.push(f);
  },

  // a plugin can replace this list with an empty one to pause the chat refresh
  get _onRefreshFunctions() {
    return IITC.chat._refreshFunctions;
  },
  set _onRefreshFunctions(functions) {
    IITC.chat._refreshFunctions = functions;
  },
};

/**
 * Schedules the next refresh of the chat, or stops the refresh when the delay is -1
 *
 * @deprecated use `IITC.chat.scheduleRefresh(delay)` instead, and `IITC.chat.pauseRefresh()` to stop the refresh
 * @function startRefreshTimeout
 * @param {number} [override] - Delay in milliseconds for the next refresh
 */
window.startRefreshTimeout = (override) => {
  if (override === -1) IITC.chat._stopRefresh();
  else IITC.chat.scheduleRefresh(override);
};

/**
 * Sends a request to the Intel API, and calls the callbacks with the arguments of a jQuery AJAX request
 * The inventory requests `getInventory` with `{ lastQueryTimestamp: 0 }` and `getHasActiveSubscription`
 * use the cache of {@link IITC.inventory}
 *
 * @deprecated use `IITC.requests.post(action, data)` instead, it returns a Promise
 * @function postAjax
 * @param {string} action - The last part of the URL, after `/r/`
 * @param {Object} data - The data to send as JSON
 * @param {Function} successCallback - Called with the response, `'success'` and the request
 * @param {Function} [errorCallback] - Called with the request, the text status and the error
 * @returns {Object|undefined} The request, with `abort()`. Undefined when a prompt blocks all requests
 */
window.postAjax = (action, data, successCallback, errorCallback) => {
  const controller = new AbortController();
  // stands in for the jqXHR the callbacks got
  const request = {
    status: 0,
    statusText: '',
    responseText: '',
    abort: () => controller.abort(),
  };
  const blocked = IITC.requests._blocked;
  const options = { signal: controller.signal };

  // inventory requests share the cache of IITC.inventory, unless a prompt blocks all requests
  const answer = (!blocked && IITC.inventory._postWithResponse(action, data, options)) || IITC.requests._postWithResponse(action, data, options);
  answer.then(
    (response) => {
      request.status = response.status;
      // as jQuery, the text status stands in for a status text the response does not have
      request.statusText = response.statusText || 'success';
      request.responseText = response.responseText;
      successCallback(response.data, 'success', request);
    },
    (error) => {
      if (!(error instanceof IITC.requests.RequestError)) throw error;
      if (!errorCallback) return;

      if (error.reason === 'blocked') {
        errorCallback(null, undefined, 'window.blockOutOfDateRequests is set');
        return;
      }

      let textStatus = error.reason;
      let errorThrown = error.cause;
      if (error.reason === 'out of date') {
        textStatus = 'success';
        errorThrown = "data.error == 'out of date'";
      } else if (error.reason === 'error') {
        errorThrown = error.statusText;
      } else if (error.reason === 'abort') {
        errorThrown = 'abort';
      }

      request.status = error.status;
      // as jQuery, the text status stands in for a status text the response does not have
      request.statusText = error.statusText || textStatus;
      request.responseText = error.responseText;
      errorCallback(request, textStatus, errorThrown);
    }
  );

  return blocked ? undefined : request;
};
