// @author         rongou
// @name           Portal Level Numbers
// @category       Layer
// @version        0.2.5
// @description    Show portal level numbers on map.

/* exported setup, changelog --eslint */
/* global IITC, L -- eslint */

var changelog = [
  { version: '0.2.5', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.2.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.portalLevelNumbers = function () {};

window.plugin.portalLevelNumbers.ICON_SIZE = 12;
window.plugin.portalLevelNumbers.MOBILE_SCALE = 1.5;

window.plugin.portalLevelNumbers.levelLayers = {};
window.plugin.portalLevelNumbers.levelLayerGroup = null;

window.plugin.portalLevelNumbers.removeLabel = function (guid) {
  var previousLayer = window.plugin.portalLevelNumbers.levelLayers[guid];
  if (previousLayer) {
    window.plugin.portalLevelNumbers.levelLayerGroup.removeLayer(previousLayer);
    delete window.plugin.portalLevelNumbers.levelLayers[guid];
  }
};

window.plugin.portalLevelNumbers.addLabel = function (guid, latLng) {
  const level = window.portals[guid].options.level;
  const previous = window.plugin.portalLevelNumbers.levelLayers[guid];
  if (previous && previous.options.level === level && previous.getLatLng().equals(latLng)) return;

  // remove old layer before updating
  window.plugin.portalLevelNumbers.removeLabel(guid);

  // the label gets a copy of the portal's point: core moves that point in place to another world copy, and the check
  // above has to see the change for the label to follow
  const label = new window.plugin.portalLevelNumbers.LevelLabel(latLng.clone(), {
    renderer: window.plugin.portalLevelNumbers.renderer,
    radius: window.plugin.portalLevelNumbers.ICON_SIZE + 3,
    level,
    guid,
    interactive: false,
  });
  window.plugin.portalLevelNumbers.levelLayers[guid] = label;
  label.addTo(window.plugin.portalLevelNumbers.levelLayerGroup);
};

// the labels are drawn on a canvas of their own: thousands of them as DOM elements slow down every pan and zoom.
// A label is a circle marker that writes its level instead of drawing a circle; its radius only bounds the text and
// its shadow, so that a redraw of the canvas around a label clears all of it
window.plugin.portalLevelNumbers.setupRenderer = function () {
  window.plugin.portalLevelNumbers.LevelLabel = L.CircleMarker.extend({
    _updatePath() {
      this._renderer._updateLevelLabel(this);
    },
  });

  const LabelRenderer = L.Canvas.extend({
    _updateLevelLabel(layer) {
      if (!this._drawing || layer._empty()) return;
      const ctx = this._ctx;
      const text = String(layer.options.level);
      const { x, y } = layer._point;
      ctx.save();
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFBB';
      // a wide and a narrow shadow keep the number readable over portals, links and the map; shadows are not scaled
      // with the canvas on retina screens
      ctx.shadowColor = 'black';
      const scale = L.Browser.retina ? 2 : 1;
      for (const blur of [10, 2]) {
        ctx.shadowBlur = blur * scale;
        ctx.fillText(text, x, y);
      }
      ctx.restore();
    },
  });

  // above portals and links, below markers; the labels take no clicks, so the pane lets them through
  const pane = window.map.createPane('plugin-portal-level-numbers');
  pane.style.pointerEvents = 'none';
  pane.style.zIndex = 550;
  window.plugin.portalLevelNumbers.renderer = new LabelRenderer({ pane });
};

// puts the points in a grid of cells of the given size, and returns a function telling whether any point within
// a rectangle, edges included, passes a test: only the points in the cells the rectangle touches are looked at
const pointGrid = (points, cellWidth, cellHeight) => {
  const rows = new Map();
  for (const point of points) {
    const cx = Math.floor(point.x / cellWidth);
    const cy = Math.floor(point.y / cellHeight);
    let row = rows.get(cy);
    if (!row) rows.set(cy, (row = new Map()));
    const cell = row.get(cx);
    if (cell) cell.push(point);
    else row.set(cx, [point]);
  }

  return (minX, minY, maxX, maxY, test) => {
    const lastX = Math.floor(maxX / cellWidth);
    const lastY = Math.floor(maxY / cellHeight);
    for (let cy = Math.floor(minY / cellHeight); cy <= lastY; cy++) {
      const row = rows.get(cy);
      if (!row) continue;
      for (let cx = Math.floor(minX / cellWidth); cx <= lastX; cx++) {
        const cell = row.get(cx);
        if (!cell) continue;
        for (const other of cell) {
          if (other.x >= minX && other.x <= maxX && other.y >= minY && other.y <= maxY && test(other)) return true;
        }
      }
    }
    return false;
  };
};

window.plugin.portalLevelNumbers.updatePortalLabels = function () {
  var SQUARE_SIZE = L.Browser.mobile
    ? (window.plugin.portalLevelNumbers.ICON_SIZE + 3) * window.plugin.portalLevelNumbers.MOBILE_SCALE
    : window.plugin.portalLevelNumbers.ICON_SIZE + 3;

  // as this is called every time layers are toggled, there's no point in doing it when the layer is off
  if (!window.map.hasLayer(window.plugin.portalLevelNumbers.levelLayerGroup)) {
    return;
  }

  const points = [];
  for (const guid in window.portals) {
    var p = window.portals[guid];
    if (p._map && p.options.data.level !== undefined) {
      // only consider portals added to the map, and that have a level set
      const { x, y } = window.map.project(p.getLatLng());
      points.push({ guid, x, y, level: p.options.level, covered: false });
    }
  }

  // a portal's level is not shown when another portal within SQUARE_SIZE of it either way, so that two labels do not
  // overlap, has a level as high and has not lost its own label yet: portals are gone through in the order of
  // window.portals, so those after the current one still have theirs
  const someInRect = pointGrid(points, SQUARE_SIZE, SQUARE_SIZE);
  for (const point of points) {
    point.covered = someInRect(
      point.x - SQUARE_SIZE,
      point.y - SQUARE_SIZE,
      point.x + SQUARE_SIZE,
      point.y + SQUARE_SIZE,
      (other) => other !== point && !other.covered && other.level >= point.level
    );
  }
  const wanted = new Set(points.filter((point) => !point.covered).map((point) => point.guid));

  // remove any not wanted
  for (const guid in window.plugin.portalLevelNumbers.levelLayers) {
    if (!wanted.has(guid)) {
      window.plugin.portalLevelNumbers.removeLabel(guid);
    }
  }

  // and add those we do
  for (const guid of wanted) {
    window.plugin.portalLevelNumbers.addLabel(guid, window.portals[guid].getLatLng());
  }
};

// as calculating portal marker visibility can take some time when there's lots of portals shown, we'll do it on
// a short timer. this way it doesn't get repeated so much
window.plugin.portalLevelNumbers.delayedUpdatePortalLabels = function (wait) {
  if (window.plugin.portalLevelNumbers.timer === undefined) {
    window.plugin.portalLevelNumbers.timer = setTimeout(function () {
      window.plugin.portalLevelNumbers.timer = undefined;
      window.plugin.portalLevelNumbers.updatePortalLabels();
    }, wait * 1000);
  }
};

var setup = function () {
  window.plugin.portalLevelNumbers.setupRenderer();

  window.plugin.portalLevelNumbers.levelLayerGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.portalLevelNumbers.levelLayerGroup, 'Portal Levels');

  IITC.hooks.on('requestFinished', function () {
    setTimeout(function () {
      window.plugin.portalLevelNumbers.delayedUpdatePortalLabels(3.0);
    }, 1);
  });
  IITC.hooks.on('mapDataRefreshEnd', function () {
    window.plugin.portalLevelNumbers.delayedUpdatePortalLabels(0.5);
  });
  window.map.on('overlayadd overlayremove', function () {
    setTimeout(function () {
      window.plugin.portalLevelNumbers.delayedUpdatePortalLabels(1.0);
    }, 1);
  });
};
