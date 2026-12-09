import { describe, it, before, after, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { clusteredPortals, installPortals, namedPortals } from './_label-overlap.js';

window.plugin = window.plugin || {};
await import('../../plugins/portal-names.js');

const portalNames = window.plugin.portalNames;

describe('portal-names', () => {
  let saved;

  before(() => {
    saved = { portals: window.portals, map: window.map };
  });

  after(() => {
    Object.assign(window, saved);
  });

  afterEach(() => {
    sinon.restore();
    portalNames.labelLayers = {};
  });

  it('names the portals with no other portal under their name, in clusters as dense as a city', () => {
    const portals = clusteredPortals(portalNames.NAME_WIDTH / 2, portalNames.NAME_HEIGHT / 2);
    installPortals(portals);
    sinon.replace(portalNames, 'addLabel', (guid) => (portalNames.labelLayers[guid] = true));

    portalNames.updatePortalLabels();

    const expected = namedPortals(portals, portalNames.NAME_WIDTH, portalNames.NAME_HEIGHT);
    expect(expected.length).to.be.within(50, 300);
    expect(Object.keys(portalNames.labelLayers).sort()).to.deep.equal(expected.sort());
  });
});
