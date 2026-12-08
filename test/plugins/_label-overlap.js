// portals for the specs of the label plugins (portal-names, portal-level-numbers), and which of them get a label,
// found by testing each pair of portals

// dense clusters of portals on a lattice of the given steps, which divide the label's size, so that many sit right on
// the edge of another's label, and some just off it; a few share the point of the portal before, some are off the
// map, without a title or without a level
export const clusteredPortals = (stepX, stepY) => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const offset = () => (random() < 0.3 ? random() - 0.5 : 0);
  const portals = [];
  for (let c = 0; c < 20; c++) {
    const cx = Math.round(random() * 4000) - 2000;
    const cy = Math.round(random() * 4000) - 2000;
    for (let k = 0; k < 50; k++) {
      const previous = portals.at(-1);
      const same = k > 0 && random() < 0.05;
      portals.push({
        guid: `p${portals.length}`,
        x: same ? previous.x : cx + Math.floor(random() * 16) * stepX + offset(),
        y: same ? previous.y : cy + Math.floor(random() * 16) * stepY + offset(),
        title: random() < 0.9 ? 'Portal' : '',
        level: random() < 0.9 ? Math.floor(random() * 9) : undefined,
        onMap: random() < 0.95,
      });
    }
  }
  return portals;
};

// the portals as window.portals has them, and a map that projects them to their points
export const installPortals = (portals) => {
  window.portals = {};
  for (const p of portals) {
    window.portals[p.guid] = {
      _map: p.onMap ? {} : undefined,
      options: { level: p.level ?? 0, data: { title: p.title, level: p.level } },
      getLatLng: () => p,
    };
  }
  window.map = { hasLayer: () => true, project: (p) => ({ x: p.x, y: p.y }) };
};

const within = (p, q, minX, minY, maxX, maxY) => q.x >= p.x + minX && q.x <= p.x + maxX && q.y >= p.y + minY && q.y <= p.y + maxY;

// a portal on the map with a title, and no other within its name's width either way and its height down
export const namedPortals = (portals, width, height) => {
  const shown = portals.filter((p) => p.onMap && p.title);
  return shown.filter((p) => !shown.some((q) => q !== p && within(p, q, -width, 0, width, height))).map((p) => p.guid);
};

// a portal on the map with a level, and none within the square around it with a level as high that has not lost its
// own label yet, going through the portals in order
export const levelledPortals = (portals, size) => {
  const shown = portals.filter((p) => p.onMap && p.level !== undefined);
  const covered = new Set();
  for (const p of shown) {
    if (shown.some((q) => q !== p && !covered.has(q) && q.level >= p.level && within(p, q, -size, -size, size, size))) {
      covered.add(p);
    }
  }
  return shown.filter((p) => !covered.has(p)).map((p) => p.guid);
};
