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
 * @type {jqXHR[]}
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

/**
 * Sends an AJAX POST request to the Ingress API.
 *
 * @memberof IITC.requests
 * @param {string} action - The last part of the URL, automatically appended to the Ingress API endpoint.
 * @param {Object} data - JSON data to post. The method is derived automatically from action but may be overridden.
 *                        Expects to be given a Hash. Strings are not supported.
 * @param {Function} successCallback - Function to call on success. See jQuery API docs for available arguments.
 * @param {Function} errorCallback - Function to call on error. Additionally, it is logged if the request failed.
 * @returns {jqXHR} The jQuery wrapped XMLHttpRequest object.
 */
IITC.requests.post = function (action, data, successCallback, errorCallback) {
  // state management functions... perhaps should be outside of this func?

  // var remove = function(data, textStatus, jqXHR) { window.requests.remove(jqXHR); };
  // var errCnt = function(jqXHR) { window.failedRequestCount++; window.requests.remove(jqXHR); };

  if (IITC.requests._latestFailureTime && IITC.requests._latestFailureTime < Date.now() - 120 * 1000) {
    // no errors in the last two minutes - clear the error count
    IITC.requests._failedCount = 0;
    IITC.requests._latestFailureTime = undefined;
  }

  var onError = function (jqXHR, textStatus, errorThrown) {
    if (textStatus === 'parsererror' && errorThrown instanceof SyntaxError) {
      IITC.requests._userLoggedOutPrompt();
    }
    IITC.requests._remove(jqXHR);
    IITC.requests._failedCount++;

    IITC.requests._latestFailureTime = Date.now();

    // pass through to the user error func, if one exists
    if (errorCallback) {
      errorCallback(jqXHR, textStatus, errorThrown);
    }
  };

  var onSuccess = function (data, textStatus, jqXHR) {
    IITC.requests._remove(jqXHR);

    // the Niantic server can return a HTTP success, but the JSON response contains an error. handle that sensibly
    if (data && data.error && data.error === 'out of date') {
      IITC.requests._failedCount++;
      // let's call the error callback in thos case...
      if (errorCallback) {
        errorCallback(jqXHR, textStatus, "data.error == 'out of date'");
      }

      IITC.requests._outOfDateUserPrompt();
    } else {
      successCallback(data, textStatus, jqXHR);
    }
  };

  // we set this flag when we want to block all requests due to having an out of date CURRENT_VERSION
  if (IITC.requests._blocked) {
    IITC.requests._failedCount++;
    IITC.requests._latestFailureTime = Date.now();

    // call the error callback, if one exists
    if (errorCallback) {
      // NOTE: error called on a setTimeout - as it won't be expected to be synchronous
      // ensures no recursion issues if the error handler immediately resends the request
      setTimeout(function () {
        errorCallback(null, undefined, 'window.blockOutOfDateRequests is set');
      }, 10);
    }
    return;
  }

  var versionStr = IITC.requests._stockParams.CURRENT_VERSION;
  var post_data = JSON.stringify($.extend({}, data, { v: versionStr }));

  var result = $.ajax({
    url: '/r/' + action,
    type: 'POST',
    data: post_data,
    context: data,
    dataType: 'json',
    success: [onSuccess],
    error: [onError],
    contentType: 'application/json; charset=utf-8',
    beforeSend: function (req) {
      req.setRequestHeader('X-CSRFToken', window.readCookie('csrftoken'));
    },
  });

  IITC.requests._add(result);

  return result;
};

/**
 * Displays a dialog prompt to the user when the IITC version is out of date.
 * Blocks all requests while the dialog is open.
 *
 * @memberof IITC.requests
 * @private
 */
IITC.requests._outOfDateUserPrompt = function () {
  // we block all requests while the dialog is open.
  if (!IITC.requests._blocked) {
    IITC.requests._blocked = true;

    window.dialog({
      title: 'Reload IITC',
      html:
        '<p>IITC is using an outdated version code. This will happen when Niantic updates the standard intel site.</p>' +
        '<p>You need to reload the page to get the updated changes.</p>' +
        '<p>If you have just reloaded the page, then an old version of the standard site script is cached somewhere.' +
        'In this case, try clearing your cache, or waiting 15-30 minutes for the stale data to expire.</p>',
      buttons: {
        RELOAD: function () {
          if (window.isApp && window.app.reloadIITC) {
            window.app.reloadIITC();
          } else {
            window.location.reload();
          }
        },
      },
      close: function () {
        IITC.requests._blocked = false;
      },
    });
  }
};

/**
 * Displays a dialog prompt to the user when they appear to be logged out.
 * Blocks all requests while the dialog is open.
 *
 * @memberof IITC.requests
 * @private
 */
IITC.requests._userLoggedOutPrompt = function () {
  // Block all requests while the dialog is open.
  if (!IITC.requests._blocked) {
    IITC.requests._blocked = true;

    window.dialog({
      title: 'Log into Intel',
      html:
        '<p>You appear to be logged out of Intel.</p>' +
        '<p>You need to reload the page OR log in using' +
        ' <a href="/" target="_blank">tab/window</a>.</p>' +
        '<p>Dismiss this dialog if you have logged back in,' +
        ' or you think this was a transient issue.</p>',
      buttons: {
        RELOAD: function () {
          if (window.isApp && window.app.reloadIITC) {
            window.app.reloadIITC();
          } else {
            window.location.reload();
          }
        },
      },
      close: function () {
        IITC.requests._blocked = false;
      },
    });
  }
};

/**
 * Adds a request to the active requests and updates the status bar
 *
 * @memberof IITC.requests
 * @private
 * @param {jqXHR} ajax - The jQuery wrapped XMLHttpRequest object.
 */
IITC.requests._add = function (ajax) {
  IITC.requests._active.push(ajax);
  IITC.statusbar.map.update();
};

/**
 * Removes a request from the active requests and updates the status bar
 *
 * @memberof IITC.requests
 * @private
 * @param {jqXHR} ajax - The jQuery wrapped XMLHttpRequest object.
 */
IITC.requests._remove = function (ajax) {
  const index = IITC.requests._active.indexOf(ajax);
  if (index !== -1) IITC.requests._active.splice(index, 1);
  IITC.statusbar.map.update();
};

/**
 * Aborts all active requests, clears the failure count and updates the status bar
 *
 * @memberof IITC.requests
 * @private
 */
IITC.requests._abortAll = function () {
  // an aborted request removes itself from the list, thus iterate over a copy
  $.each(IITC.requests._active.slice(), function (ind, actReq) {
    if (actReq) actReq.abort();
  });

  IITC.requests._active = [];
  IITC.requests._failedCount = 0;

  IITC.statusbar.map.update();
};

IITC.registerLegacyAliases(IITC.requests, {
  postAjax: 'post',
  outOfDateUserPrompt: '_outOfDateUserPrompt',
  userLoggedOutPrompt: '_userLoggedOutPrompt',
  activeRequests: '_active',
  failedRequestCount: '_failedCount',
  latestFailedRequestTime: '_latestFailureTime',
  blockOutOfDateRequests: '_blocked',
});
