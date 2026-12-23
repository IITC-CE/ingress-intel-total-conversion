import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../core/code/options.js');
await import('../../plugins/bookmarks.js');

const bookmarks = window.plugin.bookmarks;
const options = IITC.options;

describe('bookmarks options page', () => {
  let page;
  let replaced;

  const block = (title) => page.blocks.find((candidate) => candidate.title === title);

  before(() => {
    bookmarks.registerOptions();
    page = IITC.options._pages.bookmarks;
  });

  after(() => {
    delete options._pages.bookmarks;
  });

  beforeEach(() => {
    localStorage.clear();
    replaced = { confirm: globalThis.confirm, runHooks: window.runHooks, utils: IITC.utils, isApp: window.isApp };
    window.runHooks = sinon.spy();
    window.isApp = false;
    bookmarks.KEY_STORAGE = 'plugin-bookmarks';
    sinon.stub(bookmarks, 'refreshBkmrks');
    sinon.stub(console, 'log');
    sinon.stub(console, 'warn');
  });

  afterEach(() => {
    globalThis.confirm = replaced.confirm;
    window.runHooks = replaced.runHooks;
    window.isApp = replaced.isApp;
    IITC.utils = replaced.utils;
    sinon.restore();
  });

  it('exports the bookmarks with non-ASCII characters escaped', () => {
    localStorage.setItem('plugin-bookmarks', '{"maps":{"idOthers":{"label":"Café"}}}');

    expect(block('Export bookmarks').data()).to.equal('{"maps":{"idOthers":{"label":"Caf\\u00e9"}}}');
    expect(block('Export bookmarks')).to.include({ filename: 'IITC-bookmarks.json' });
  });

  it('replaces the bookmarks with imported ones', () => {
    expect(block('Import bookmarks').onData('{"maps":{},"portals":{}}')).to.equal('Imported bookmarks');

    expect(localStorage.getItem('plugin-bookmarks')).to.equal('{"maps":{},"portals":{}}');
    expect(bookmarks.refreshBkmrks.calledOnce).to.be.true;
    expect(window.runHooks.calledWith('pluginBkmrksEdit', { target: 'all', action: 'import' })).to.be.true;
  });

  it('refuses text that is not bookmarks and keeps the bookmarks', () => {
    localStorage.setItem('plugin-bookmarks', '{}');

    for (const text of ['not json', '"abc"', '[1]', '{"maps":{}}', '{"maps":{},"portals":[]}']) {
      expect(() => block('Import bookmarks').onData(text), text).to.throw('These are not bookmarks');
    }
    expect(localStorage.getItem('plugin-bookmarks')).to.equal('{}');
  });

  it('imports a picked file, and nothing when none is picked', async () => {
    IITC.utils = { importFile: sinon.stub().resolves([{ name: 'b.json', text: '{"maps":{},"portals":{}}' }]) };
    expect(await bookmarks.optImport()).to.equal('Imported bookmarks');
    expect(localStorage.getItem('plugin-bookmarks')).to.equal('{"maps":{},"portals":{}}');

    IITC.utils = { importFile: sinon.stub().resolves([]) };
    expect(await bookmarks.optImport()).to.be.undefined;
  });

  it('deletes all bookmarks only when confirmed', () => {
    sinon.stub(bookmarks, 'createStorage');
    sinon.stub(bookmarks, 'loadStorage');
    localStorage.setItem('plugin-bookmarks', '{}');

    globalThis.confirm = () => false;
    expect(block('Delete all bookmarks').action()).to.be.undefined;
    expect(localStorage.getItem('plugin-bookmarks')).to.equal('{}');

    globalThis.confirm = () => true;
    expect(block('Delete all bookmarks').action()).to.equal('Deleted all bookmarks');
    expect(localStorage.getItem('plugin-bookmarks')).to.be.null;
  });

  describe('folders', () => {
    beforeEach(() => {
      bookmarks.currentProject = {
        maps: { idOthers: { label: 'Others' }, f1: { label: 'Home' } },
        portals: { idOthers: { label: 'Others' }, f2: { label: 'Farm' } },
      };
      sinon.stub(bookmarks, 'saveStorage');
    });

    it('lists the folders of both kinds, without the one for bookmarks outside folders', () => {
      expect(page.blocks.find((candidate) => candidate.type === 'repeat').over()).to.deep.equal([
        { id: 'maps/f1', title: 'Home (maps)', type: 'maps', folderId: 'f1' },
        { id: 'portals/f2', title: 'Farm (portals)', type: 'portals', folderId: 'f2' },
      ]);
    });

    it('tells how to add a folder while there is none', () => {
      const hint = page.blocks.find((candidate) => candidate.type === 'text');

      expect(hint.visible()).to.be.false;

      bookmarks.currentProject = { maps: { idOthers: { label: 'Others' } }, portals: { idOthers: { label: 'Others' } } };

      expect(hint.visible()).to.be.true;
    });

    it('shows folder names as typed, though they are stored escaped', () => {
      bookmarks.currentProject.maps.f1.label = bookmarks.escapeHtml('Tom & Jerry <b> "x" \'y\' a/b c\\d');

      expect(bookmarks.folders()[0].title).to.equal('Tom & Jerry <b> "x" \'y\' a/b c\\d (maps)');
    });

    it('draws the page again when the bookmarks are saved', () => {
      bookmarks.saveStorage.restore();
      const refresh = sinon.stub();
      const replacedRefresh = options.refresh;
      options.refresh = refresh;
      try {
        bookmarks.saveStorage();
      } finally {
        options.refresh = replacedRefresh;
      }
      expect(refresh.calledOnceWith('bookmarks')).to.be.true;
    });

    it('renames a folder to the name given in a dialog that shows the current name', async () => {
      const rename = page.blocks.find((candidate) => candidate.type === 'repeat').blocks[0];
      bookmarks.currentProject.portals.f2.label = 'Tom &amp; Jerry';
      const promptText = sinon.stub().resolves(undefined);
      IITC.utils = { promptText };

      expect(await rename.action({ type: 'portals', folderId: 'f2' })).to.be.undefined;
      expect(promptText.firstCall.args[0]).to.deep.equal({ title: 'Rename folder', value: 'Tom & Jerry' });
      expect(bookmarks.saveStorage.called).to.be.false;

      promptText.resolves('Farm <b>');
      expect(await rename.action({ type: 'portals', folderId: 'f2' })).to.equal('Renamed');
      expect(bookmarks.currentProject.portals.f2.label).to.equal('Farm &lt;b&gt;');
      expect(bookmarks.saveStorage.calledOnce).to.be.true;
    });
  });

  it('offers the box position only on the desktop', () => {
    const boxBlocks = page.blocks.filter((candidate) => candidate.title?.includes('box'));
    expect(boxBlocks.every((candidate) => candidate.visible())).to.be.true;

    window.isApp = true;
    expect(boxBlocks.every((candidate) => candidate.visible() === false)).to.be.true;
  });

  it('opens in place of the dialog', () => {
    const open = sinon.stub();
    const replacedOpen = options.open;
    options.open = open;
    try {
      bookmarks.manualOpt();
    } finally {
      options.open = replacedOpen;
    }
    expect(open.calledOnceWith('bookmarks')).to.be.true;
  });
});

describe('bookmarks map button', () => {
  let replaced;

  beforeEach(() => {
    replaced = { L: globalThis.L, map: window.map, statusBox: bookmarks.statusBox, box: bookmarks.box };
    globalThis.L = {
      ...replaced.L,
      DomUtil: {
        create: (tag, className, parent) => {
          const element = document.createElement(tag);
          if (className) element.className = className;
          parent?.append(element);
          return element;
        },
      },
      DomEvent: {
        on: (element, type, handler) => element.addEventListener(type, handler),
        preventDefault: (event) => event.preventDefault(),
        disableClickPropagation() {},
      },
      Control: {
        extend: (proto) =>
          class {
            addTo() {
              document.body.append(proto.onAdd());
              return this;
            }
          },
      },
    };
    document.body.innerHTML = '<div id="bookmarksBox"><a id="bookmarksMin"></a></div>';
    bookmarks.box = document.getElementById('bookmarksBox');
    bookmarks.statusBox = { show: 1, page: 0, pos: { x: 100, y: 100 } };
    sinon.stub(bookmarks, 'saveStorageBox');
  });

  afterEach(() => {
    globalThis.L = replaced.L;
    window.map = replaced.map;
    bookmarks.statusBox = replaced.statusBox;
    bookmarks.box = replaced.box;
    delete bookmarks.boxButton;
    sinon.restore();
  });

  it('opens the box and hides while it is open', () => {
    bookmarks.statusBox.show = 0;
    bookmarks.addBoxButton();
    const container = document.querySelector('.iitc-bookmarks-button');
    const button = container.querySelector('a');
    const minimize = document.getElementById('bookmarksMin');
    expect(container.style.display).to.equal('');
    expect(button.accessKey).to.equal('v');

    button.click();
    expect(document.getElementById('bookmarksBox').style.height).to.equal('auto');
    expect(bookmarks.statusBox.show).to.equal(1);
    expect(container.style.display).to.equal('none');
    expect(button.accessKey).to.equal('');
    expect(minimize.accessKey).to.equal('v');

    bookmarks.switchStatusBkmrksBox(0);
    expect(document.getElementById('bookmarksBox').style.height).to.equal('0px');
    expect(bookmarks.statusBox.show).to.equal(0);
    expect(container.style.display).to.equal('');
    expect(button.accessKey).to.equal('v');
    expect(minimize.accessKey).to.equal('');
  });

  it('starts hidden when the box was left open', () => {
    bookmarks.addBoxButton();
    const container = document.querySelector('.iitc-bookmarks-button');
    expect(container.style.display).to.equal('none');
    expect(container.querySelector('a').accessKey).to.equal('');
    expect(document.getElementById('bookmarksMin').accessKey).to.equal('v');
  });
});

describe('bookmarks lists', () => {
  let replaced;
  let replacedRefresh;

  const ids = (folders) => Object.fromEntries(Object.entries(folders).map(([id, folder]) => [id, Object.keys(folder.bkmrk)]));

  beforeEach(() => {
    replaced = { box: bookmarks.box, currentProject: bookmarks.currentProject };
    replacedRefresh = options.refresh;
    options.refresh = () => {};
    sinon.stub(console, 'log');
    localStorage.clear();
    bookmarks.setupContent();
    bookmarks.box = $(bookmarks.htmlBkmrksBox)[0];
    const bookmark = (guid) => ({ guid, latlng: '1,2', label: guid });
    bookmarks.currentProject = {
      maps: bookmarks.emptyList(),
      portals: {
        f1: { label: 'Farm', state: 1, bkmrk: { b1: bookmark('guid1'), b2: bookmark('guid2') } },
        f2: { label: 'Home', state: 1, bkmrk: {} },
        idOthers: { label: 'Others', state: 1, bkmrk: { b3: bookmark('guid3') } },
      },
    };
    bookmarks.saveStorage();
    bookmarks.loadList('portals');
  });

  afterEach(() => {
    Object.assign(bookmarks, replaced);
    options.refresh = replacedRefresh;
    localStorage.clear();
    sinon.restore();
  });

  it('draws the lists when the pane opens, with the changes made while it was closed', () => {
    sinon.stub(bookmarks, 'makeListsSortable');
    const drawn = () => [...bookmarks.box.querySelectorAll('.bkmrk')].map((item) => item.id);
    expect(drawn()).to.deep.equal(['b1', 'b2', 'b3']);

    delete bookmarks.currentProject.portals.f1.bkmrk.b2;
    bookmarks.saveStorage();
    bookmarks.refreshBkmrks();
    expect(drawn()).to.deep.equal(['b1', 'b2', 'b3']);

    expect(bookmarks.renderPane()).to.equal(bookmarks.box);
    expect(drawn()).to.deep.equal(['b1', 'b3']);
  });

  it('saves the new order also when the box is not on the page', () => {
    const list = bookmarks.box.querySelector('#bkmrk_portals');
    list.querySelector('#f2').after(list.querySelector('#f1'));
    bookmarks.sortFolder('bkmrk_portals');
    expect(Object.keys(bookmarks.currentProject.portals)).to.deep.equal(['f2', 'f1', 'idOthers']);

    list.querySelector('#f2 ul').append(list.querySelector('#b1'));
    bookmarks.sortBookmark('bkmrk_portals');
    expect(ids(bookmarks.currentProject.portals)).to.deep.equal({ f2: ['b1'], f1: ['b2'], idOthers: ['b3'] });
  });
});

describe('bookmarks stars', () => {
  let replaced;
  let layers;

  const bookmark = (guid) => ({ guid, latlng: '1,2', label: 'Tetrahelix' });

  beforeEach(() => {
    layers = new Set();
    replaced = {
      L: globalThis.L,
      registerMarkerForOMS: window.registerMarkerForOMS,
      utils: IITC.utils,
      map: IITC.map,
      currentProject: bookmarks.currentProject,
      starLayers: bookmarks.starLayers,
      starLayerGroup: bookmarks.starLayerGroup,
    };
    // a minimal Leaflet: markers that register themselves in the layer group they are added to
    globalThis.L = {
      Icon: class {},
      Marker: class {
        on() {}
        bindTooltip() {}
        addTo(group) {
          group.layers.add(this);
        }
      },
    };
    IITC.map = { tooltipAnchors: { pinHead: [0, 0] } };
    window.registerMarkerForOMS = () => {};
    IITC.utils = { ...IITC.utils, isTouchDevice: () => true };
    bookmarks.starLayers = {};
    bookmarks.starLayerGroup = { layers, removeLayer: (layer) => layers.delete(layer) };
    // the same portal imported twice, under two bookmark ids
    bookmarks.currentProject = {
      maps: {},
      portals: { idOthers: { label: 'Others', bkmrk: { b1: bookmark('guid1'), b2: bookmark('guid1'), b3: bookmark('guid2') } } },
    };
  });

  afterEach(() => {
    globalThis.L = replaced.L;
    window.registerMarkerForOMS = replaced.registerMarkerForOMS;
    IITC.map = replaced.map;
    IITC.utils = replaced.utils;
    bookmarks.currentProject = replaced.currentProject;
    bookmarks.starLayers = replaced.starLayers;
    bookmarks.starLayerGroup = replaced.starLayerGroup;
  });

  it('puts a single star on a portal bookmarked twice', () => {
    bookmarks.addAllStars();

    expect(layers.size).to.equal(2);
    expect(Object.keys(bookmarks.starLayers)).to.have.members(['guid1', 'guid2']);
  });

  it('keeps the star while a duplicate bookmark of the portal remains', () => {
    bookmarks.addAllStars();

    delete bookmarks.currentProject.portals.idOthers.bkmrk.b1;
    bookmarks.editStar({ target: 'portal', action: 'remove', guid: 'guid1' });
    expect(layers.size).to.equal(2);
    expect(bookmarks.starLayers).to.have.property('guid1');

    delete bookmarks.currentProject.portals.idOthers.bkmrk.b2;
    bookmarks.editStar({ target: 'portal', action: 'remove', guid: 'guid1' });
    expect(layers.size).to.equal(1);
    expect(bookmarks.starLayers).to.not.have.property('guid1');
  });
});
