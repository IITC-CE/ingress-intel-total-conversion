/* global IITC, L, log -- eslint */

/**
 * Manages rendering of map data (portals, links, fields) into Leaflet.
 *
 * @memberof IITC.map
 * @class Renderer
 */
IITC.map.Renderer = function () {
  this.portalMarkerScale = undefined;

  // longitude every entity is drawn around: each one goes to its world copy nearest this anchor
  this.worldAnchorLng = window.map.getCenter().lng;
  window.map.on('move', () => {
    const centerLng = window.map.getCenter().lng;
    // a drag wrapped by worldCopyJump, setView, flyTo or a long pan can take the view away from the anchor;
    // the margin keeps small moves cheap and stops entities near the antipode from flipping between copies
    if (Math.abs(centerLng - this.worldAnchorLng) <= IITC.map.Renderer.WORLD_ANCHOR_MARGIN) return;

    this.worldAnchorLng = centerLng;
    this.placeOnWorldCopy();
  });
};

/**
 * How far in degrees the map center may move away from the world anchor before every entity is placed again.
 * Entities stay on the copy shown while the view is narrower than 270 degrees minus the longitude span of a shape
 *
 * @type {number}
 * @memberof IITC.map.Renderer
 */
IITC.map.Renderer.WORLD_ANCHOR_MARGIN = 45;

/**
 * Default style for link polylines
 *
 * @type {Object}
 * @memberof IITC.map.Renderer
 */
IITC.map.Renderer.LINK_STYLE = { opacity: 1, weight: 2 };

/**
 * Default style for field polygons
 *
 * @type {Object}
 * @memberof IITC.map.Renderer
 */
IITC.map.Renderer.FIELD_STYLE = { fillOpacity: 0.25 };

// Niantic fake link entities from field data; their GUIDs are the field GUID (ending ".b") with an edge suffix appended
const FAKED_LINK_GUID_REGEX = /^[0-9a-f]{32}.b_[ab][bc]$/;

/**
 * Initiates a render pass. It's called at the start of making a batch of data requests to the servers.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {L.LatLngBounds} bounds - The bounds within which the render pass will occur.
 */
IITC.map.Renderer.prototype.startRenderPass = function (bounds) {
  this.deletedGuid = {}; // object - represents the set of all deleted game entity GUIDs seen in a render pass

  this.seenPortalsGuid = {};
  this.seenLinksGuid = {};
  this.seenFieldsGuid = {};
  // newest timestamp of the placeholders made in this pass, by portal guid and team
  this.seenPlaceholders = new Map();

  // we pad the bounds used for clearing a litle bit, as entities are sometimes returned outside of their specified tile boundaries
  // this will just avoid a few entity removals at start of render when they'll just be added again
  const paddedBounds = bounds.pad(0.1);

  this.clearPortalsOutsideBounds(paddedBounds);

  this.clearLinksOutsideBounds(paddedBounds);
  this.clearFieldsOutsideBounds(paddedBounds);

  this.rescalePortalMarkers();
};

/**
 * Clears portals outside the specified bounds.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {L.LatLngBounds} bounds - The bounds to check against.
 */
IITC.map.Renderer.prototype.clearPortalsOutsideBounds = function (bounds) {
  for (const guid in window.portals) {
    const p = window.portals[guid];
    // clear portals outside visible bounds - unless it's the selected portal, or it's relevant to artifacts
    if (!bounds.contains(p.getLatLng()) && guid !== window.selectedPortal && !window.artifact.isInterestingPortal(guid)) {
      // remove the marker as a layer first
      // deletion will be done at endRenderPass
      p.remove();
    }
  }
};

/**
 * Clears links that are outside the specified bounds.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {L.LatLngBounds} bounds - The bounds to check against for link removal.
 */
IITC.map.Renderer.prototype.clearLinksOutsideBounds = function (bounds) {
  for (const guid in window.links) {
    const l = window.links[guid];

    // NOTE: our geodesic lines can have lots of intermediate points. the bounds calculation hasn't been optimised for this
    // so can be particularly slow. a simple bounds check based on start+end point will be good enough for this check
    const lls = l.getLatLngs();
    const linkBounds = new L.LatLngBounds(lls);

    if (!bounds.intersects(linkBounds)) {
      this.deleteLinkEntity(guid);
    }
  }
};

/**
 * Clears fields that are outside the specified bounds.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {L.LatLngBounds} bounds - The bounds to check against for field removal.
 */
IITC.map.Renderer.prototype.clearFieldsOutsideBounds = function (bounds) {
  for (const guid in window.fields) {
    const f = window.fields[guid];

    // NOTE: our geodesic polys can have lots of intermediate points. the bounds calculation hasn't been optimised for this
    // so can be particularly slow. a simple bounds check based on corner points will be good enough for this check
    const lls = f.getLatLngs();
    const fieldBounds = new L.LatLngBounds([lls[0], lls[1]]).extend(lls[2]);

    if (!bounds.intersects(fieldBounds)) {
      this.deleteFieldEntity(guid);
    }
  }
};

/**
 * Processes tile data including deleted entity GUIDs and game entities.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Object} tiledata - Data for a specific map tile.
 */
IITC.map.Renderer.prototype.processTileData = function (tiledata) {
  this.processDeletedGameEntityGuids(tiledata.deletedGameEntityGuids || []);
  this.processGameEntities(tiledata.gameEntities || []);
};

/**
 * Processes deleted game entity GUIDs and removes them from the map.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Array} deleted - Array of deleted game entity GUIDs.
 */
IITC.map.Renderer.prototype.processDeletedGameEntityGuids = function (deleted) {
  for (const guid of deleted) {
    if (!(guid in this.deletedGuid)) {
      this.deletedGuid[guid] = true; // flag this guid as having being processed

      if (guid === window.selectedPortal) {
        // the rare case of the selected portal being deleted. clear the details tab and deselect it
        IITC.portal.display.renderDetails(null);
      }

      this.deleteEntity(guid);
    }
  }
};

/**
 * Processes game entities (fields, links, portals) and creates them on the map.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Array} entities - Array of game entities.
 * @param {string} details - Details for the {@link IITC.portal.decode} function.
 */
IITC.map.Renderer.prototype.processGameEntities = function (entities, details) {
  // details expected in IITC.portal.decode

  // we loop through the entities three times - for fields, links and portals separately
  // this is a reasonably efficient work-around for leafletjs limitations on svg render order

  for (const ent of entities) {
    if (ent[2][0] === 'r' && !(ent[0] in this.deletedGuid)) {
      this.createFieldEntity(ent);
    }
  }

  for (const ent of entities) {
    if (ent[2][0] === 'e' && !(ent[0] in this.deletedGuid)) {
      this.createLinkEntity(ent);
    }
  }

  for (const ent of entities) {
    if (ent[2][0] === 'p' && !(ent[0] in this.deletedGuid)) {
      this.createPortalEntity(ent, details);
    }
  }
};

/**
 * Ends a render pass. This includes cleanup and processing of any remaining data.
 * Called when the render is considered complete.
 *
 * @function
 * @memberof IITC.map.Renderer
 */
IITC.map.Renderer.prototype.endRenderPass = function () {
  let countp = 0,
    countl = 0,
    countf = 0;

  // check to see if there are any entities we haven't seen. if so, delete them
  for (const guid in window.portals) {
    // special case for selected portal - it's kept even if not seen
    // artifact (e.g. jarvis shard) portals are also kept - but they're always 'seen'
    if (!(guid in this.seenPortalsGuid) && guid !== window.selectedPortal) {
      this.deletePortalEntity(guid);
      countp++;
    }
  }
  for (const guid in window.links) {
    if (!(guid in this.seenLinksGuid)) {
      this.deleteLinkEntity(guid);
      countl++;
    }
  }
  for (const guid in window.fields) {
    if (!(guid in this.seenFieldsGuid)) {
      this.deleteFieldEntity(guid);
      countf++;
    }
  }

  log.debug(`Render: end cleanup: removed ${countp} portals, ${countl} links, ${countf} fields`);

  // reorder portals to be after links/fields
  this.bringPortalsToFront();
};

/**
 * Brings portal markers to the front of the map view, ensuring they are rendered above links and fields.
 *
 * @function
 * @memberof IITC.map.Renderer
 */
IITC.map.Renderer.prototype.bringPortalsToFront = function () {
  for (const guid in window.portals) {
    window.portals[guid].bringToFront();
  }

  // artifact portals are always brought to the front, above all others
  window.artifact.getInterestingPortals().forEach(function (guid) {
    if (window.portals[guid] && window.portals[guid]._map) {
      window.portals[guid].bringToFront();
    }
  });
};

/**
 * Deletes an entity (portal, link, or field) from the map based on its GUID.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {string} guid - The globally unique identifier of the entity to delete.
 */
IITC.map.Renderer.prototype.deleteEntity = function (guid) {
  this.deletePortalEntity(guid);
  this.deleteLinkEntity(guid);
  this.deleteFieldEntity(guid);
};

/**
 * Deletes a portal entity from the map based on its GUID.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {string} guid - The globally unique identifier of the portal to delete.
 */
IITC.map.Renderer.prototype.deletePortalEntity = function (guid) {
  if (guid in window.portals) {
    const p = window.portals[guid];
    IITC.ornaments.removePortal(p);
    this.removePortalFromMapLayer(p);
    delete window.portals[guid];
    IITC.hooks.fire('portalRemoved', { portal: p, data: p.options.data });
  }
};

/**
 * Deletes a link entity from the map based on its GUID.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {string} guid - The globally unique identifier of the link to delete.
 */
IITC.map.Renderer.prototype.deleteLinkEntity = function (guid) {
  if (guid in window.links) {
    const l = window.links[guid];
    l.remove();
    delete window.links[guid];
    IITC.hooks.fire('linkRemoved', { link: l, data: l.options.data });
  }
};

/**
 * Deletes a field entity from the map based on its GUID.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {string} guid - The globally unique identifier of the field to delete.
 */
IITC.map.Renderer.prototype.deleteFieldEntity = function (guid) {
  if (guid in window.fields) {
    const f = window.fields[guid];
    f.remove();
    delete window.fields[guid];
    IITC.hooks.fire('fieldRemoved', { field: f, data: f.options.data });
  }
};

/**
 * Creates a placeholder portal entity. This is used when the portal is not fully loaded,
 * but its existence is known from links/fields.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {string} guid - The globally unique identifier of the portal.
 * @param {number} latE6 - The latitude of the portal in E6 format.
 * @param {number} lngE6 - The true (unshifted) longitude of the portal in E6 format.
 * @param {string} team - The team faction of the portal.
 * @param {number} [timestamp=0] - Timestamp of the portal data. Defaults to 0 to allow newer data sources to override
 */
IITC.map.Renderer.prototype.createPlaceholderPortalEntity = function (guid, latE6, lngE6, team, timestamp) {
  // intel no longer returns portals at anything but the closest zoom
  // stock intel creates 'placeholder' portals from the data in links/fields - IITC needs to do the same
  // we only have the portal guid, lat/lng coords, and the faction - no other data
  // having the guid, at least, allows the portal details to be loaded once it's selected. however,
  // no highlighters, portal level numbers, portal names, useful counts of portals, etc are possible

  // zero will mean any other source of portal data will have a higher timestamp
  timestamp = timestamp || 0;

  // links and fields share their ends, and every tile they cross sends them again: a placeholder already
  // made in this pass for the same team and data at least as recent brings nothing new
  const key = `${guid}|${team}`;
  if (this.seenPlaceholders.get(key) >= timestamp && guid in window.portals) return;
  this.seenPlaceholders.set(key, timestamp);

  const ent = [
    guid, // ent[0] = guid
    timestamp, // ent[1] = timestamp
    // ent[2] = an array with the entity data
    [
      'p', // 0 - a portal
      team, // 1 - team
      latE6, // 2 - lat
      lngE6, // 3 - lng
    ],
  ];

  this.createPortalEntity(ent, 'core'); // placeholder
};

// pull a longitude to the world copy nearest the anchor, so an entity crossing the antimeridian
// spans the short way round instead of ~360 degrees
const nearestWorldCopy = (lngE6, anchorE6) => lngE6 - Math.round((lngE6 - anchorE6) / (360 * 1e6)) * 360 * 1e6;

// lay out a link or field on a single world copy: the points stay continuous across the antimeridian
// and the whole shape goes to the copy nearest the anchor, independent of the tile that delivered it
const worldCopyLatLngs = (points, anchorE6) => {
  const lngsE6 = points.map((point) => nearestWorldCopy(point.lngE6, points[0].lngE6));
  const midE6 = (Math.min(...lngsE6) + Math.max(...lngsE6)) / 2;
  const offsetE6 = nearestWorldCopy(midE6, anchorE6) - midE6;
  return points.map((point, i) => new L.LatLng(point.latE6 / 1e6, (lngsE6[i] + offsetE6) / 1e6));
};

const linkEnds = (data) => [
  { latE6: data.oLatE6, lngE6: data.oLngE6 },
  { latE6: data.dLatE6, lngE6: data.dLngE6 },
];

// move a drawn link or field to the given world copy
const moveShapeToWorldCopy = (shape, latlngs) => {
  if (shape.getLatLngs()[0].lng !== latlngs[0].lng) shape.setLatLngs(latlngs);
};

// move a portal marker to the given world copy - its data keeps the true longitude
// the stored point is mutated in place, so layers sharing it (labels, ornaments) follow the marker
const moveToWorldCopy = (portal, lng) => {
  const pos = portal.getLatLng();
  if (pos.lng === lng) return;
  pos.lng = lng;
  portal.setLatLng(pos);
};

/**
 * Creates a portal entity from the provided game entity data.
 * If the portal already exists and the new data is more recent, it replaces the existing data.
 *
 * The entity data keeps the true longitude, the marker is drawn on the world copy nearest the world anchor
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Array} ent - An array representing the game entity.
 * @param {string} details - Detail level expected in {@link IITC.portal.decode} (e.g., 'core', 'summary').
 */
IITC.map.Renderer.prototype.createPortalEntity = function (ent, details) {
  this.seenPortalsGuid[ent[0]] = true; // flag we've seen it

  let previousData = undefined;

  const data = IITC.portal.decode(ent[2], details);
  const guid = ent[0];

  // add missing fields
  data.guid = guid;
  if (!data.timestamp) {
    data.timestamp = ent[1];
  }

  // LEGACY - TO BE REMOVED AT SOME POINT! use .guid, .timestamp and .data instead
  data.ent = ent;

  // check if entity already exists
  const oldPortal = guid in window.portals;

  if (oldPortal) {
    // yes. now check to see if the entity data we have is newer than that in place
    const p = window.portals[guid];

    if (!p.willUpdate(data)) {
      // this data doesn't bring new detail - abort processing
      // re-add the portal to the relevant layer (does nothing if already in the correct layer)
      // useful for portals outside the view
      this.addPortalToMapLayer(p);
      return p;
    }

    // the data we have is newer. many data changes require re-rendering of the portal
    // (e.g. level changed, so size is different, or stats changed so highlighter is different)

    // remember the old details, for the callback
    previousData = structuredClone(p.getDetails());
  }

  const latlng = new L.LatLng(data.latE6 / 1e6, nearestWorldCopy(data.lngE6, this.worldAnchorLng * 1e6) / 1e6);

  let marker = undefined;
  if (oldPortal) {
    // update marker style/highlight and layer
    marker = window.portals[data.guid];
    marker.updateDetails(data);

    if (IITC.portal.details.isFresh(guid)) {
      const oldDetails = IITC.portal.details.get(guid);
      if (data.timestamp > oldDetails.timestamp) {
        // data is more recent than the cached details so we remove them from the cache
        IITC.portal.details.remove(guid);
      }
    }

    IITC.hooks.fire('portalAdded', { portal: marker, previousData: previousData });
  } else {
    marker = IITC.portal.marker.create(latlng, data);

    // in case of incomplete data while having fresh details in cache, update the portal with those details
    if (IITC.portal.details.isFresh(guid)) {
      const oldDetails = IITC.portal.details.get(guid);
      if (data.timestamp > oldDetails.timestamp) {
        // data is more recent than the cached details so we remove them from the cache
        IITC.portal.details.remove(guid);
      } else if (marker.willUpdate(oldDetails)) {
        marker.updateDetails(oldDetails);
      }
    }

    IITC.hooks.fire('portalAdded', { portal: marker });

    window.portals[data.guid] = marker;
  }

  // updateDetails places the marker on the true longitude, so the world copy is applied afterwards
  moveToWorldCopy(marker, latlng.lng);

  IITC.ornaments.addPortal(marker);

  // TODO? postpone adding to the map layer
  this.addPortalToMapLayer(marker);

  return marker;
};

/**
 * Creates a field entity from the provided game entity data.
 *
 * The entity data keeps the true longitudes of the corners, the polygon is drawn on the world copy nearest the world anchor
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Array} ent - An array representing the game entity.
 */
IITC.map.Renderer.prototype.createFieldEntity = function (ent) {
  // every tile a field crosses sends it again: a copy already handled in this pass brings nothing new
  if (this.seenFieldsGuid[ent[0]] && window.fields[ent[0]]?.options.timestamp >= ent[1]) return;

  this.seenFieldsGuid[ent[0]] = true; // flag we've seen it

  const data = {
    // type: ent[2][0],
    timestamp: ent[1],
    team: ent[2][1],
    points: ent[2][2].map(function (arr) {
      return { guid: arr[0], latE6: arr[1], lngE6: arr[2] };
    }),
  };

  // create placeholder portals for field corners. we already do links, but there are the odd case where this is useful
  for (let i = 0; i < 3; i++) {
    const p = data.points[i];
    this.createPlaceholderPortalEntity(p.guid, p.latE6, p.lngE6, data.team, 0);
  }

  // check if entity already exists
  if (ent[0] in window.fields) {
    // yes. in theory, we should never get updated data for an existing field. they're created, and they're destroyed - never changed
    // but theory and practice may not be the same thing...
    const f = window.fields[ent[0]];

    if (f.options.timestamp >= ent[1]) return; // this data is identical (or order) than that rendered - abort processing

    // the data we have is newer - two options
    // 1. just update the data, assume the field render appearance is unmodified
    // 2. delete the entity, then re-create with the new data
    this.deleteFieldEntity(ent[0]); // option 2, for now
  }

  const team = window.teamStringToId(ent[2][1]);
  const latlngs = worldCopyLatLngs(data.points, this.worldAnchorLng * 1e6);

  const poly = L.geodesicPolygon(latlngs, {
    fillColor: window.COLORS[team],
    ...IITC.map.Renderer.FIELD_STYLE,
    stroke: false,
    interactive: false,

    team: team,
    ent: ent, // LEGACY - TO BE REMOVED AT SOME POINT! use .guid, .timestamp and .data instead
    guid: ent[0],
    timestamp: data.timestamp,
    data: data,
  });

  IITC.hooks.fire('fieldAdded', { field: poly });

  window.fields[ent[0]] = poly;

  // TODO? postpone adding to the layer??
  if (!IITC.filters.filterField(poly)) poly.addTo(window.map);
};

/**
 * Creates a link entity from the provided game entity data.
 *
 * The entity data keeps the true longitudes of both ends, the line is drawn on the world copy nearest the world anchor
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Array} ent - An array representing the game entity.
 */
IITC.map.Renderer.prototype.createLinkEntity = function (ent) {
  // Niantic have been faking link entities, based on data from fields
  // these faked links are sent along with the real portal links, causing duplicates
  // the faked ones all have longer GUIDs, based on the field GUID (with _ab, _ac, _bc appended)
  if (FAKED_LINK_GUID_REGEX.test(ent[0])) return;

  // every tile a link crosses sends it again: a copy already handled in this pass brings nothing new
  if (this.seenLinksGuid[ent[0]] && window.links[ent[0]]?.options.timestamp >= ent[1]) return;

  this.seenLinksGuid[ent[0]] = true; // flag we've seen it

  const data = {
    // TODO add other properties and check correction direction
    //    type:   ent[2][0],
    timestamp: ent[1],
    team: ent[2][1],
    oGuid: ent[2][2],
    oLatE6: ent[2][3],
    oLngE6: ent[2][4],
    dGuid: ent[2][5],
    dLatE6: ent[2][6],
    dLngE6: ent[2][7],
  };

  // create placeholder entities for link start and end points (before checking if the link itself already exists
  this.createPlaceholderPortalEntity(data.oGuid, data.oLatE6, data.oLngE6, data.team, data.timestamp);
  this.createPlaceholderPortalEntity(data.dGuid, data.dLatE6, data.dLngE6, data.team, data.timestamp);

  // check if entity already exists
  if (ent[0] in window.links) {
    const l = window.links[ent[0]];
    if (l.options.timestamp >= ent[1]) return; // this data is older or identical to the rendered data - abort processing

    // the data is newer/better - two options
    // 1. just update the data. assume the link render appearance is unmodified
    // 2. delete the entity, then re-create it with the new data
    this.deleteLinkEntity(ent[0]); // option 2 - for now
  }

  const team = window.teamStringToId(ent[2][1]);
  const latlngs = worldCopyLatLngs(linkEnds(data), this.worldAnchorLng * 1e6);
  const poly = L.geodesicPolyline(latlngs, {
    color: window.COLORS[team],
    ...IITC.map.Renderer.LINK_STYLE,
    interactive: false,

    team: team,
    ent: ent, // LEGACY - TO BE REMOVED AT SOME POINT! use .guid, .timestamp and .data instead
    guid: ent[0],
    timestamp: ent[1],
    data: data,
  });

  IITC.hooks.fire('linkAdded', { link: poly });

  window.links[ent[0]] = poly;

  if (!IITC.filters.filterLink(poly)) poly.addTo(window.map);
};

/**
 * Rescales portal markers based on the current map zoom level.
 *
 * @function
 * @memberof IITC.map.Renderer
 */
IITC.map.Renderer.prototype.rescalePortalMarkers = function () {
  if (this.portalMarkerScale === undefined || this.portalMarkerScale !== IITC.portal.marker.scale()) {
    this.portalMarkerScale = IITC.portal.marker.scale();

    log.debug(`Render: map zoom ${window.map.getZoom()} changes portal scale to ${IITC.portal.marker.scale()} - redrawing all portals`);

    // NOTE: we're not calling this because it resets highlights - we're calling it as it
    // resets the style (inc size) of all portal markers, applying the new scale
    IITC.portal.highlighter.resetAll();

    IITC.ornaments.reload();
  }
};

/**
 * Adds a portal to the visible map layer.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Object} portal - The portal object to add to the map layer.
 */
IITC.map.Renderer.prototype.addPortalToMapLayer = function (portal) {
  if (!IITC.filters.filterPortal(portal)) portal.addTo(window.map);
};

/**
 * Removes a portal from the visible map layer.
 *
 * @function
 * @memberof IITC.map.Renderer
 * @param {Object} portal - The portal object to remove from the map layer.
 */
IITC.map.Renderer.prototype.removePortalFromMapLayer = function (portal) {
  // remove it from the portalsLevels layer
  portal.remove();
};

/**
 * Moves every rendered entity to its world copy nearest the world anchor.
 * The copy is derived from the true longitudes kept in the entity data, so it doesn't depend on earlier placement
 *
 * @memberof IITC.map.Renderer
 */
IITC.map.Renderer.prototype.placeOnWorldCopy = function () {
  const anchorE6 = this.worldAnchorLng * 1e6;

  for (const guid in window.portals) {
    const portal = window.portals[guid];
    moveToWorldCopy(portal, nearestWorldCopy(portal.options.data.lngE6, anchorE6) / 1e6);
  }

  for (const guid in window.links) {
    const link = window.links[guid];
    moveShapeToWorldCopy(link, worldCopyLatLngs(linkEnds(link.options.data), anchorE6));
  }

  for (const guid in window.fields) {
    const field = window.fields[guid];
    moveShapeToWorldCopy(field, worldCopyLatLngs(field.options.data.points, anchorE6));
  }
};

IITC.registerLegacyAliases(IITC.map, {
  Render: 'Renderer',
});
