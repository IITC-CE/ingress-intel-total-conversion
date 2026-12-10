import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, log */
/* eslint-disable no-unused-expressions */

await import('../core/code/portal.js');
await import('../core/code/portal_decode.js');
await import('../core/code/_deprecated.js');

// other specs replace IITC.portal.decode with a stub, so each test puts the real one back
const decode = IITC.portal.decode;

const core = () => ['p', 'E', 52500000, 13400000];
const summary = () => [...core(), 7, 85, 8, 'https://img', 'Fountain', ['sc5_p'], true, false, [[['jarvis']], [['amar', 'x']]], 1700000000000];
const detailed = () => [
  ...summary(),
  [['Agent', 'Portal Shield', 'RARE', { MITIGATION: '40' }], null],
  [['Agent', 8, 6000]],
  'Owner',
  ['jarvis', 'Jarvis Shard', [3, 5]],
];
const extended = (history) => [...detailed(), history];

describe('IITC.portal.decode', () => {
  let replaced;
  let warn;

  beforeEach(() => {
    replaced = IITC.portal.decode;
    IITC.portal.decode = decode;
    warn = sinon.stub(log, 'warn');
  });

  afterEach(() => {
    IITC.portal.decode = replaced;
    sinon.restore();
  });

  it('decodes a core portal', () => {
    expect(decode(core(), 'core')).to.deep.equal({ team: 'E', latE6: 52500000, lngE6: 13400000 });
  });

  it('decodes the summary of a portal', () => {
    expect(decode(summary(), 'summary')).to.deep.equal({
      team: 'E',
      latE6: 52500000,
      lngE6: 13400000,
      level: 7,
      health: 85,
      resCount: 8,
      image: 'https://img',
      title: 'Fountain',
      ornaments: ['sc5_p'],
      mission: true,
      mission50plus: false,
      artifactBrief: { fragment: { jarvis: [] }, target: { amar: ['x'] } },
      timestamp: 1700000000000,
    });
  });

  it('decodes the details of a portal, with empty history when the server sends none', () => {
    const data = decode(detailed(), 'detailed');

    expect(data.mods).to.deep.equal([{ owner: 'Agent', name: 'Portal Shield', rarity: 'RARE', stats: { MITIGATION: '40' } }, null]);
    expect(data.resonators).to.deep.equal([{ owner: 'Agent', level: 8, energy: 6000 }]);
    expect(data.owner).to.equal('Owner');
    expect(data.artifactDetail).to.deep.equal({ type: 'jarvis', displayName: 'Jarvis Shard', fragments: [3, 5] });
    expect(data.history).to.deep.equal({ _raw: 0, visited: false, captured: false, scoutControlled: false });
    expect(warn.called).to.be.false;
  });

  it('decodes the history bits of a portal', () => {
    expect(decode(extended(5), 'extended').history).to.deep.equal({ _raw: 5, visited: true, captured: false, scoutControlled: true });
  });

  it('accepts any known length by default', () => {
    [core(), summary(), detailed(), extended(1)].forEach((a) => decode(a));

    expect(warn.called).to.be.false;
  });

  it('warns about a length unexpected for the level of details', () => {
    decode(core(), 'summary');

    expect(warn.calledOnceWith('Unexpected portal data length: 4 (summary)')).to.be.true;
  });

  it('warns about details asked for but missing, and leaves them out', () => {
    const data = decode([...summary(), null, null, null, null], 'detailed');

    expect(data).to.not.have.property('mods');
    expect(warn.calledOnceWith('Portal details missing')).to.be.true;
  });

  it('throws on an entity that is not a portal', () => {
    expect(() => decode(['l', 'E'])).to.throw('not a portal');
  });

  it('throws on an unknown level of details', () => {
    expect(() => decode(detailed(), 'detail')).to.throw('unknown details "detail"');
  });
});

describe('window.decodeArray', () => {
  let replaced;

  beforeEach(() => {
    replaced = IITC.portal.decode;
    IITC.portal.decode = decode;
  });

  afterEach(() => {
    IITC.portal.decode = replaced;
  });

  it('gives IITC.portal.decode as its portal', () => {
    expect(window.decodeArray.portal).to.equal(IITC.portal.decode);
  });

  it('replaces the decoder IITC uses when a plugin assigns its portal', () => {
    const custom = () => ({});

    window.decodeArray.portal = custom;

    expect(IITC.portal.decode).to.equal(custom);
  });

  it('decodes a summary and details with the current decoder', () => {
    const spy = sinon.spy(() => ({}));
    IITC.portal.decode = spy;

    window.decodeArray.portalSummary(summary());
    window.decodeArray.portalDetail(detailed());

    expect(spy.args.map(([, details]) => details)).to.deep.equal(['summary', 'detailed']);
  });
});
