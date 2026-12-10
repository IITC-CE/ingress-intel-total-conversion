/* global IITC, log -- eslint */

/**
 * @file Decode the on-network array entity format into an object format closer to that used before
 * makes much more sense as an object, means that existing code didn't need to change, and it's what the
 * stock intel site does internally too (the array format is only on the network)
 */

/**
 * Parses a mod array into an object.
 *
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} arr - The mod array.
 * @returns {Object|null} Parsed mod object or null if the input is falsy.
 */
const parseMod = (arr) => {
  if (!arr) {
    return null;
  }
  return {
    owner: arr[0],
    name: arr[1],
    rarity: arr[2],
    stats: arr[3],
  };
};

/**
 * Parses a resonator array into an object.
 *
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} arr - The resonator array.
 * @returns {Object|null} Parsed resonator object or null if the input is falsy.
 */
const parseResonator = (arr) => {
  if (!arr) {
    return null;
  }
  return {
    owner: arr[0],
    level: arr[1],
    energy: arr[2],
  };
};

/**
 * Parses an artifact brief array into an object.
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} arr - The artifact brief array.
 * @returns {Object|null} Parsed artifact brief object or null if the input is falsy.
 */
const parseArtifactBrief = (arr) => {
  if (!arr) {
    return null;
  }

  // array index 0 is for fragments at the portal. index 1 is for target portals
  // each of those is two dimensional - not sure why. part of this is to allow for multiple types of artifacts,
  // with their own targets, active at once - but one level for the array is enough for that

  // making a guess - first level is for different artifact types, second index would allow for
  // extra data for that artifact type

  // we'll use the type as the key - and store any additional array values as the value
  // that will be an empty array for now, so only object keys are useful data
  const decodeArtifactArray = (entries) => Object.fromEntries(entries.map(([type, ...values]) => [type, values]));

  return {
    fragment: decodeArtifactArray(arr[0]),
    target: decodeArtifactArray(arr[1]),
  };
};

/**
 * Parses an artifact detail array into an object.
 *
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} arr - The artifact detail array.
 * @returns {Object|null} Parsed artifact detail object or null if the input is falsy.
 */
const parseArtifactDetail = (arr) => {
  if (!arr) {
    return null;
  }
  // empty artifact data is pointless - ignore it
  if (arr.length === 3 && arr[0] === '' && arr[1] === '' && arr[2].length === 0) {
    return null;
  }
  return {
    type: arr[0],
    displayName: arr[1],
    fragments: arr[2],
  };
};

/**
 * Parses a history detail bit array into an object.
 *
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {number} bitarray - The history detail bit array.
 * @returns {Object} Parsed history detail object.
 */
const parseHistoryDetail = (bitarray) => ({
  _raw: bitarray,
  visited: !!(bitarray & 1),
  captured: !!(bitarray & 2),
  scoutControlled: !!(bitarray & 4),
});

// there's also a 'placeholder' portal - generated from the data in links/fields. only has team/lat/lng

const CORE_PORTAL_DATA_LENGTH = 4;

/**
 * Parses the core portal data from an array.
 *
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the core data of a portal.
 */
const corePortalData = (a) => ({
  // a[0] == type (always 'p')
  team: a[1],
  latE6: a[2],
  lngE6: a[3],
});

const SUMMARY_PORTAL_DATA_LENGTH = 14;
const DETAILED_PORTAL_DATA_LENGTH = SUMMARY_PORTAL_DATA_LENGTH + 4;
const EXTENDED_PORTAL_DATA_LENGTH = DETAILED_PORTAL_DATA_LENGTH + 1;

/**
 * Parses the summary portal data from an array.
 *
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the summary data of a portal.
 */
const summaryPortalData = (a) => ({
  level: a[4],
  health: a[5],
  resCount: a[6],
  image: a[7],
  title: a[8],
  ornaments: a[9],
  mission: a[10],
  mission50plus: a[11],
  artifactBrief: parseArtifactBrief(a[12]),
  timestamp: a[13],
});

/**
 * Parses the detailed portal data from an array.
 *
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the detailed data of a portal.
 */
const detailsPortalData = (a) => ({
  mods: a[SUMMARY_PORTAL_DATA_LENGTH].map(parseMod),
  resonators: a[SUMMARY_PORTAL_DATA_LENGTH + 1].map(parseResonator),
  owner: a[SUMMARY_PORTAL_DATA_LENGTH + 2],
  artifactDetail: parseArtifactDetail(a[SUMMARY_PORTAL_DATA_LENGTH + 3]),
});

/**
 * Parses the extended portal data from an array.
 * @memberof IITC.portal
 * @inner
 * @private
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the extended data of a portal.
 */
const extendedPortalData = (a) => ({
  history: parseHistoryDetail(a[DETAILED_PORTAL_DATA_LENGTH] || 0),
});

// lengths of the portal array expected at each level of details
const dataLen = {
  core: [CORE_PORTAL_DATA_LENGTH],
  summary: [SUMMARY_PORTAL_DATA_LENGTH],
  detailed: [EXTENDED_PORTAL_DATA_LENGTH, DETAILED_PORTAL_DATA_LENGTH],
  extended: [EXTENDED_PORTAL_DATA_LENGTH, SUMMARY_PORTAL_DATA_LENGTH],
  anyknown: [CORE_PORTAL_DATA_LENGTH, SUMMARY_PORTAL_DATA_LENGTH, DETAILED_PORTAL_DATA_LENGTH, EXTENDED_PORTAL_DATA_LENGTH],
};

/**
 * Portal data decoded by {@link IITC.portal.decode}. The core fields are always there; the summary ones come
 * with a summary or a longer array, the detailed ones with portal details, and `history` with portal details
 * or extended data
 *
 * @memberof IITC.portal
 * @typedef {Object} PortalData
 * @property {string} team - Team as sent by the server, such as `E`, `R` or `N`
 * @property {number} latE6 - Latitude multiplied by 1e6
 * @property {number} lngE6 - Longitude multiplied by 1e6
 * @property {number} [level] - Portal level
 * @property {number} [health] - Health, in percent
 * @property {number} [resCount] - Number of resonators
 * @property {string} [image] - URL of the portal image
 * @property {string} [title] - Portal title
 * @property {string[]} [ornaments] - IDs of the ornaments on the portal, see {@link IITC.ornaments}
 * @property {boolean} [mission] - Whether a mission starts at the portal
 * @property {boolean} [mission50plus] - Whether 50 or more missions start at the portal
 * @property {?{fragment: Object<string, Array>, target: Object<string, Array>}} [artifactBrief] - Artifact
 *           types with fragments at the portal and the ones that target it
 * @property {number} [timestamp] - Server timestamp of the data, in milliseconds
 * @property {Array<?{owner: string, name: string, rarity: string, stats: Object<string, string>}>} [mods] - Mods,
 *           null for an empty slot
 * @property {Array<?{owner: string, level: number, energy: number}>} [resonators] - Resonators
 * @property {string} [owner] - Agent who owns the portal
 * @property {?{type: string, displayName: string, fragments: number[]}} [artifactDetail] - Artifact fragments
 *           at the portal
 * @property {{_raw: number, visited: boolean, captured: boolean, scoutControlled: boolean}} [history] - Agent's
 *           history at the portal
 */

/**
 * Decodes an array of portal data into a more detailed object format.
 *
 * @memberof IITC.portal
 * @param {Array} a - Array containing portal data.
 * @param {string} [details='anyknown'] - The level of detail to decode.
 *                                        Can be 'core', 'summary', 'detailed', 'extended', or 'anyknown'.
 * @returns {IITC.portal.PortalData|undefined} An object containing decoded portal data, nothing without an array
 * @throws {Error} When the array is not a portal or `details` is none of the levels above
 */
const decode = (a, details) => {
  if (!a) {
    log.warn('Argument not specified');
    return;
  }

  if (a[0] !== 'p') {
    throw new Error('IITC.portal.decode: not a portal');
  }

  details ||= 'anyknown';
  if (!Object.hasOwn(dataLen, details)) {
    throw new Error(`IITC.portal.decode: unknown details "${details}"`);
  }
  if (!dataLen[details].includes(a.length)) {
    log.warn(`Unexpected portal data length: ${a.length} (${details})`);
  }

  const data = corePortalData(a);

  if (a.length >= SUMMARY_PORTAL_DATA_LENGTH) {
    Object.assign(data, summaryPortalData(a));
  }

  if (a.length >= DETAILED_PORTAL_DATA_LENGTH) {
    if (a[SUMMARY_PORTAL_DATA_LENGTH]) {
      Object.assign(data, detailsPortalData(a));
    } else if (details === 'detailed') {
      log.warn('Portal details missing');
    }
  }

  if (a.length >= EXTENDED_PORTAL_DATA_LENGTH || details === 'extended' || details === 'detailed') {
    Object.assign(data, extendedPortalData(a));
    if (data.history.captured && !data.history.visited) {
      log.warn(`Inconsistent history data found in portal "${data.title}"`);
    }
  }

  return data;
};

IITC.portal.decode = decode;
