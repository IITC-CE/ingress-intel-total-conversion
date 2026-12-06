/* global IITC, log -- eslint */

/**
 * Passcode redeeming: the passcode field, the request and the dialog with the rewards
 *
 * @memberof IITC
 * @namespace redeem
 */
IITC.redeem = {};

/**
 * Short names of the items in the short format of the rewards, by the lowercase item name
 *
 * @memberof IITC.redeem
 * @type {Object}
 */
IITC.redeem.shortNames = {
  'portal shield': 'S',
  'force amp': 'FA',
  'link amp': 'LA',
  heatsink: 'H',
  multihack: 'M',
  turret: 'T',
  'unusual object': 'U',
  resonator: 'R',
  'xmp burster': 'X',
  'power cube': 'C',
  media: 'M',
  'ultra strike': 'US',
};

/**
 * HTTP status codes and corresponding messages returned by the redemption API.
 *
 * @memberof IITC.redeem
 * @type {Object}
 */
IITC.redeem.statuses = {
  429: 'You have been rate-limited by the server. Wait a bit and try again.',
  500: 'Internal server error',
};

/**
 * Handles the response from the passcode redeeming API.
 *
 * @alias IITC.redeem._handleResponse
 * @private
 * @param {string} passcode - The passcode the response is to
 * @param {Object} data - The data returned by the API.
 */
const handleResponse = function (passcode, data) {
  if (data.error) {
    log.error('Error redeeming passcode "' + passcode + '": ' + data.error);
    window.dialog({
      title: 'Error: ' + passcode,
      html: '<strong>' + data.error + '</strong>',
    });
    return;
  }
  if (!data.rewards) {
    log.error('Error redeeming passcode "' + passcode + '": ', data);
    window.dialog({
      title: 'Error: ' + passcode,
      html: '<strong>An unexpected error occured</strong>',
    });
    return;
  }

  if (data.playerData) {
    window.PLAYER = data.playerData;
    window.setupPlayerStat();
  }

  let format = IITC.options.get('iitc.passcodeFormat');

  var formatHandlers = {
    short: IITC.redeem.formatShort,
    long: IITC.redeem.formatLong,
  };
  if (!formatHandlers[format]) format = 'long';

  var html = formatHandlers[format](data.rewards);

  var buttons = {};
  Object.keys(formatHandlers).forEach(function (label) {
    if (label === format) return;

    buttons[label.toUpperCase()] = function () {
      $(this).dialog('close');
      IITC.options.set('iitc.passcodeFormat', label);
      handleResponse(passcode, data);
    };
  });

  // Display it
  window.dialog({
    title: 'Passcode: ' + passcode,
    html: html,
    buttons: buttons,
  });
};

IITC.redeem._handleResponse = handleResponse;

/**
 * Formats passcode reward data into a long, detailed html string.
 *
 * @memberof IITC.redeem
 * @param {Object} data - The reward data.
 * @returns {string} Formatted string representing the detailed rewards.
 */
IITC.redeem.formatLong = function (data) {
  var html = '<p><strong>Passcode confirmed. Acquired items:</strong></p><ul class="redeemReward">';

  if (data.other) {
    data.other.forEach(function (item) {
      html += '<li>' + window.escapeHtmlSpecialChars(item) + '</li>';
    });
  }

  if (0 < data.xm) html += '<li>' + window.escapeHtmlSpecialChars(data.xm) + ' XM</li>';
  if (0 < data.ap) html += '<li>' + window.escapeHtmlSpecialChars(data.ap) + ' AP</li>';

  if (data.inventory) {
    data.inventory.forEach(function (type) {
      type.awards.forEach(function (item) {
        html += '<li>' + item.count + 'x ';

        var l = item.level;
        if (0 < l) {
          l = parseInt(l);
          html += '<span class="itemlevel" style="color:' + window.COLORS_LVL[l] + '">L' + l + '</span> ';
        }

        html += window.escapeHtmlSpecialChars(type.name) + '</li>';
      });
    });
  }

  html += '</ul>';
  return html;
};

/**
 * Formats passcode reward data into a short, concise html string.
 *
 * @memberof IITC.redeem
 * @param {Object} data - The reward data.
 * @returns {string} Formatted string representing the concise rewards.
 */
IITC.redeem.formatShort = function (data) {
  let awards = [];
  if (data.other) {
    awards = data.other.map((item) => window.escapeHtmlSpecialChars(item));
  }

  if (0 < data.xm) awards.push(window.escapeHtmlSpecialChars(data.xm) + ' XM');
  if (0 < data.ap) awards.push(window.escapeHtmlSpecialChars(data.ap) + ' AP');

  if (data.inventory) {
    data.inventory.forEach(function (type) {
      type.awards.forEach(function (item) {
        var str = '';
        if (item.count > 1) str += item.count + '&nbsp;';

        if (IITC.redeem.shortNames[type.name.toLowerCase()]) {
          var shortName = IITC.redeem.shortNames[type.name.toLowerCase()];

          let l = item.level;
          if (0 < l) {
            l = parseInt(l);
            str += '<span class="itemlevel" style="color:' + window.COLORS_LVL[l] + '">' + shortName + l + '</span>';
          } else {
            str += shortName;
          }
        } else {
          // no short name known
          let l = item.level;
          if (0 < l) {
            l = parseInt(l);
            str += '<span class="itemlevel" style="color:' + window.COLORS_LVL[l] + '">L' + l + '</span> ';
          }
          str += type.name;
        }

        awards.push(str);
      });
    });
  }

  return '<p class="redeemReward">' + awards.join(', ') + '</p>';
};

/**
 * Sets up the redeem functionality, binding to UI elements.
 *
 * @memberof IITC.redeem
 */
IITC.redeem.setup = function () {
  $('#redeem').on('keypress', function (e) {
    if (e.which !== 13) return;

    var passcode = $(this).val();
    passcode = passcode.replace(/[^\x20-\x7E]+/g, ''); // removes non-printable characters
    if (!passcode) return;

    window.postAjax(
      'redeemReward',
      { passcode: passcode },
      function (data) {
        handleResponse(passcode, data);
      },
      function (response) {
        var extra = '';
        if (response.status) {
          extra = (IITC.redeem.statuses[response.status] || 'The server indicated an error.') + ' (HTTP ' + response.status + ')';
        } else {
          extra = 'No status code was returned.';
        }
        window.dialog({
          title: 'Request failed: ' + passcode,
          html: '<strong>The HTTP request failed.</strong> ' + extra,
        });
      }
    );
  });
};

IITC.registerLegacyAliases(IITC.redeem, {
  REDEEM_SHORT_NAMES: 'shortNames',
  REDEEM_STATUSES: 'statuses',
  formatPasscodeLong: 'formatLong',
  formatPasscodeShort: 'formatShort',
  setupRedeem: 'setup',
});
