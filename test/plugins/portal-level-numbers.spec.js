import { describe, it, before, after, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { clusteredPortals, installPortals, levelledPortals } from './_label-overlap.js';

window.plugin = window.plugin || {};
await import('../../plugins/portal-level-numbers.js');

const levelNumbers = window.plugin.portalLevelNumbers;

describe('portal-level-numbers', () => {
  let saved;

  before(() => {
    saved = { portals: window.portals, map: window.map };
  });

  after(() => {
    Object.assign(window, saved);
  });

  afterEach(() => {
    sinon.restore();
    levelNumbers.levelLayers = {};
  });

  it('labels the portals with no portal of a level as high around them, in clusters as dense as a city', () => {
    const portals = clusteredPortals(7.5, 7.5);
    installPortals(portals);
    sinon.replace(levelNumbers, 'addLabel', (guid) => (levelNumbers.levelLayers[guid] = true));

    levelNumbers.updatePortalLabels();

    const expected = levelledPortals(portals, 15);
    expect(expected.length).to.be.within(100, 800);
    expect(Object.keys(levelNumbers.levelLayers).sort()).to.deep.equal(expected.sort());
  });
});
