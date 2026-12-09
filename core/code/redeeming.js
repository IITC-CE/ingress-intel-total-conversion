/* global IITC, L, log -- eslint */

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
  'heat sink': 'HS',
  'multi-hack': 'MH',
  'softbank ultra link': 'SBUL',
  'ito en transmuter (+)': 'ITO+',
  'ito en transmuter (-)': 'ITO-',
  turret: 'T',
  'unusual object': 'U',
  resonator: 'R',
  'xmp burster': 'X',
  'power cube': 'C',
  hypercube: 'HC',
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
 * Template of the level of an item, in the colour of the level ({label} is the level with a letter in front)
 * @type {String}
 * @memberof IITC.redeem
 */
IITC.redeem.levelTemplate = '<span class="itemlevel" style="color:{color}">{label}</span>';

/**
 * Template of the rewards in the long format ({items} are the rewards made with longItemTemplate)
 * @type {String}
 * @memberof IITC.redeem
 */
IITC.redeem.longTemplate = '<p><strong>Passcode confirmed. Acquired items:</strong></p><ul class="redeemReward">{items}</ul>';

/**
 * Template of a reward in the long format
 * @type {String}
 * @memberof IITC.redeem
 */
IITC.redeem.longItemTemplate = '<li>{item}</li>';

/**
 * Template of the rewards in the short format ({items} are the rewards, separated by commas)
 * @type {String}
 * @memberof IITC.redeem
 */
IITC.redeem.shortTemplate = '<p class="redeemReward">{items}</p>';

/**
 * Template of the error in the dialog of a passcode the server did not accept
 * @type {String}
 * @memberof IITC.redeem
 */
IITC.redeem.errorTemplate = '<strong>{error}</strong>';

/**
 * Template of the dialog of a request that failed ({reason} is the message for the HTTP status)
 * @type {String}
 * @memberof IITC.redeem
 */
IITC.redeem.requestFailedTemplate = '<strong>The HTTP request failed.</strong> {reason}';

// the level of an award with `letter` in front, in the colour of the level; empty for an award without a level
const formatLevel = (level, letter) => {
  if (!(level > 0)) return '';
  const number = parseInt(level);
  return L.Util.template(IITC.redeem.levelTemplate, { color: window.COLORS_LVL[number], label: letter + number });
};

// the name of an item after its level, if it has one
const withLevel = (level, name) => (level ? `${level} ${name}` : name);

/**
 * Handles the response from the passcode redeeming API.
 *
 * @alias IITC.redeem._handleResponse
 * @private
 * @param {string} passcode - The passcode the response is to
 * @param {Object} data - The data returned by the API.
 */
const handleResponse = (passcode, data) => {
  if (data.error) {
    log.error(`Error redeeming passcode "${passcode}": ${data.error}`);
    window.dialog({
      title: `Error: ${passcode}`,
      html: L.Util.template(IITC.redeem.errorTemplate, { error: IITC.utils.escapeHtml(data.error) }),
    });
    return;
  }
  if (!data.rewards) {
    log.error(`Error redeeming passcode "${passcode}": `, data);
    window.dialog({
      title: `Error: ${passcode}`,
      html: L.Util.template(IITC.redeem.errorTemplate, { error: 'An unexpected error occurred' }),
    });
    return;
  }

  if (data.playerData) {
    window.PLAYER = data.playerData;
    window.setupPlayerStat();
  }

  const formats = {
    short: IITC.redeem.formatShort,
    long: IITC.redeem.formatLong,
  };
  let format = IITC.options.get('iitc.passcodeFormat');
  if (!formats[format]) format = 'long';

  const buttons = {};
  for (const label of Object.keys(formats)) {
    if (label === format) continue;

    // `this` is the element of the dialog
    buttons[label.toUpperCase()] = function () {
      $(this).dialog('close');
      IITC.options.set('iitc.passcodeFormat', label);
      handleResponse(passcode, data);
    };
  }

  window.dialog({
    title: `Passcode: ${passcode}`,
    html: formats[format](data.rewards),
    buttons,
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
  const { escapeHtml } = IITC.utils;
  const items = (data.other ?? []).map((item) => escapeHtml(item));

  if (0 < data.xm) items.push(`${escapeHtml(data.xm)} XM`);
  if (0 < data.ap) items.push(`${escapeHtml(data.ap)} AP`);

  for (const type of data.inventory ?? []) {
    for (const award of type.awards) {
      items.push(`${award.count}x ${withLevel(formatLevel(award.level, 'L'), escapeHtml(type.name))}`);
    }
  }

  return L.Util.template(IITC.redeem.longTemplate, {
    items: items.map((item) => L.Util.template(IITC.redeem.longItemTemplate, { item })).join(''),
  });
};

/**
 * Formats passcode reward data into a short, concise html string.
 *
 * @memberof IITC.redeem
 * @param {Object} data - The reward data.
 * @returns {string} Formatted string representing the concise rewards.
 */
IITC.redeem.formatShort = function (data) {
  const { escapeHtml } = IITC.utils;
  const awards = (data.other ?? []).map((item) => escapeHtml(item));

  if (0 < data.xm) awards.push(`${escapeHtml(data.xm)} XM`);
  if (0 < data.ap) awards.push(`${escapeHtml(data.ap)} AP`);

  for (const type of data.inventory ?? []) {
    const shortName = IITC.redeem.shortNames[type.name.toLowerCase()];
    for (const award of type.awards) {
      const count = award.count > 1 ? `${award.count}&nbsp;` : '';
      if (shortName) {
        awards.push(count + (formatLevel(award.level, shortName) || shortName));
      } else {
        awards.push(count + withLevel(formatLevel(award.level, 'L'), escapeHtml(type.name)));
      }
    }
  }

  return L.Util.template(IITC.redeem.shortTemplate, { items: awards.join(', ') });
};

/**
 * Sets up the redeem functionality, binding to UI elements.
 *
 * @memberof IITC.redeem
 */
IITC.redeem.setup = function () {
  const input = document.getElementById('redeem');
  input?.addEventListener('keydown', (event) => {
    // Safari sends the Enter that confirms an IME composition after compositionend: not composing, but keyCode 229
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;

    // removes non-printable characters
    const passcode = input.value.replace(/[^\x20-\x7E]+/g, '');
    if (!passcode) return;

    window.postAjax(
      'redeemReward',
      { passcode },
      (data) => handleResponse(passcode, data),
      (response) => {
        // no response for a request postAjax blocks, as it does once IITC is out of date
        const reason = response?.status
          ? `${IITC.redeem.statuses[response.status] || 'The server indicated an error.'} (HTTP ${response.status})`
          : 'No status code was returned.';
        window.dialog({
          title: `Request failed: ${passcode}`,
          html: L.Util.template(IITC.redeem.requestFailedTemplate, { reason }),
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
