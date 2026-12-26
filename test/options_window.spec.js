import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../core/code/hooks.js');
// taken before any test runs, so no spy another spec leaves on window.runHooks gets in the way
const realRunHooks = window.runHooks;
await import('../core/code/utils.js');
await import('../core/code/options.js');
await import('../core/code/options_general.js');
await import('../core/code/options_render.js');
await import('../core/code/options_window.js');
await import('../core/code/panes.js');

const options = IITC.options;
const view = options._view;

// lets scheduled redraws run
const settle = () => new Promise((resolve) => setTimeout(resolve));

const click = (element) => element.dispatchEvent(new document.defaultView.MouseEvent('click'));

// the label text of a nav entry, without what the search found
const navTitles = () => [...view.root.querySelectorAll('.iitc-options-page-title')].map((title) => title.textContent);
const navLink = (pageId) => view.root.querySelector(`.iitc-options-page-link[data-page="${pageId}"]`);

describe('options window', () => {
  let dialogs;
  let replaced;
  let replacedUtils;
  let replacedPane;

  before(() => {
    options.register('about', { title: 'About IITC', blocks: [{ type: 'text', text: 'Version 1' }] });
    options.register('window-zeta', { title: 'Zeta', blocks: [{ type: 'boolean', key: 'flag', title: 'Show quokka portals' }] });
    options.register('window-alpha', {
      title: 'Alpha',
      blocks: [
        { type: 'string', key: 'name', title: 'Name', description: 'Quokkas shown on the map' },
        { type: 'text', text: () => `Name is ${options.get('window-alpha.name')}` },
        { type: 'text', text: 'Wombats: 42 seen' },
        { type: 'text', text: `Numbats ${'and more numbats '.repeat(10)}` },
      ],
    });
  });

  beforeEach(() => {
    localStorage.clear();
    dialogs = [];
    replaced = { dialog: window.dialog, runHooks: window.runHooks };
    replacedPane = IITC.panes.current;
    window.runHooks = realRunHooks;
    replacedUtils = IITC.utils;
    IITC.utils = { ...IITC.utils, isSmartphone: () => false };
    window.dialog = (options) => {
      document.body.append(options.html);
      const dialog = { options, dialog: sinon.spy() };
      dialogs.push(dialog);
      return dialog;
    };
  });

  afterEach(() => {
    // closes the window as the dialog would
    if (view.dialog) {
      view.root?.remove();
      view.dialog.options.closeCallback();
    }
    view.root?.remove();
    view.root = null;
    view.pageId = undefined;
    view.query = '';
    if ('toolbox' in replaced) IITC.toolbox = replaced.toolbox;
    delete replaced.toolbox;
    Object.assign(window, replaced);
    IITC.utils = replacedUtils;
    sinon.restore();
    IITC.panes.current = replacedPane;
  });

  // the pages and options of this spec leave the process shared with the other specs
  const forget = (...pageIds) => {
    for (const pageId of pageIds) {
      delete options._pages[pageId];
      delete options._extensions[pageId];
      document.getElementById(`options-access-key-${pageId}`)?.remove();
      for (const key of Object.keys(options._definitions)) {
        if (options._definitions[key].pageId === pageId) delete options._definitions[key];
      }
    }
  };

  after(() => {
    forget('about', 'window-zeta', 'window-alpha');
  });

  it('lists IITC and About first, then the other pages by title', () => {
    const ids = options._pageIds();
    expect(ids.slice(0, 2)).to.deep.equal(['iitc', 'about']);
    expect(ids.indexOf('window-alpha')).to.be.below(ids.indexOf('window-zeta'));
  });

  it('opens a dialog on the first page, with the list in front in a narrow window', () => {
    expect(options.open()).to.be.true;

    expect(dialogs).to.have.lengthOf(1);
    expect(dialogs[0].options.title).to.equal('Options');
    // the OK button that closes the window, as in other dialogs
    expect(dialogs[0].options).to.not.have.property('buttons');
    expect(navTitles().slice(0, 2)).to.deep.equal(['General', 'About IITC']);
    expect(navLink('iitc').getAttribute('aria-current')).to.equal('page');
    expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('General');
    expect(view.root.querySelector('.iitc-options-content [data-page="iitc"]')).to.exist;
    expect(view.root.dataset.view).to.equal('list');
  });

  it('gives the dialog a fixed height, lower on a lower screen', () => {
    replaced.innerHeight = window.innerHeight;
    window.innerHeight = 900;
    options.open();
    expect(dialogs[0].options.height).to.equal(560);

    view.root.remove();
    view.dialog.options.closeCallback();
    window.innerHeight = 400;
    options.open();
    expect(dialogs[1].options.height).to.equal(384);
  });

  it('opens on a given page, in front of the list', () => {
    options.open('window-alpha');

    expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('Alpha');
    expect(view.root.dataset.view).to.equal('page');
  });

  it('refuses a page that is not registered', () => {
    sinon.stub(globalThis.log, 'warn');
    expect(options.open('no-such-page')).to.be.false;
    expect(dialogs).to.be.empty;
  });

  it('shows the page chosen in the list, and goes back to the list', () => {
    options.open();

    const zetaLink = navLink('window-zeta');
    click(zetaLink);
    expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('Zeta');
    expect(navLink('window-zeta')).to.equal(zetaLink);
    expect(zetaLink.getAttribute('aria-current')).to.equal('page');
    expect(navLink('iitc').hasAttribute('aria-current')).to.be.false;
    expect(view.root.dataset.view).to.equal('page');

    click(view.root.querySelector('.iitc-options-back'));
    expect(view.root.dataset.view).to.equal('list');
  });

  it('moves to another page in the open window instead of opening a second one', () => {
    options.open();
    options.open('window-zeta');

    expect(dialogs).to.have.lengthOf(1);
    expect(dialogs[0].dialog.calledWith('moveToTop')).to.be.true;
    expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('Zeta');
  });

  it('shows another page from its top, and keeps the place on the same page', () => {
    options.open();
    const content = view.root.querySelector('.iitc-options-content');

    content.scrollTop = 50;
    click(navLink(view.pageId));
    expect(content.scrollTop).to.equal(50);

    click(navLink('window-zeta'));
    expect(content.scrollTop).to.equal(0);

    content.scrollTop = 50;
    options.open('iitc');
    expect(content.scrollTop).to.equal(0);
  });

  it('opens again on the page chosen last', () => {
    options.open('window-zeta');
    view.root.remove();
    view.dialog.options.closeCallback();

    options.open();

    expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('Zeta');
  });

  describe('search', () => {
    const type = (text) => {
      const input = view.root.querySelector('.iitc-options-search');
      input.value = text;
      input.dispatchEvent(new document.defaultView.Event('input'));
    };

    it('lists the pages whose title or texts match, with what was found', () => {
      options.open();

      type('QUOKKA');

      expect(navTitles()).to.deep.equal(['Alpha', 'Zeta']);
      expect(navLink('window-alpha').querySelector('.iitc-options-found').textContent).to.equal('Quokkas shown on the map');

      type('about iitc');
      expect(navTitles()).to.deep.equal(['About IITC']);
      expect(navLink('about').querySelector('.iitc-options-found')).to.be.null;
    });

    it('finds texts of the blocks, and shortens long ones', () => {
      options.open();

      type('42 seen');
      expect(navLink('window-alpha').querySelector('.iitc-options-found').textContent).to.equal('Wombats: 42 seen');

      type('numbats');
      const found = navLink('window-alpha').querySelector('.iitc-options-found').textContent;
      expect(found).to.have.lengthOf(80);
      expect(found.endsWith('…')).to.be.true;
    });

    it('clears the search on Escape instead of closing the window', () => {
      options.open();
      type('quokka');
      const input = view.root.querySelector('.iitc-options-search');
      const closed = sinon.spy();
      view.root.parentElement.addEventListener('keydown', closed);

      input.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(input.value).to.equal('');
      expect(navTitles()).to.include('Zeta').and.include('General');
      expect(closed.called).to.be.false;

      input.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(closed.calledOnce).to.be.true;
      view.root.parentElement.removeEventListener('keydown', closed);
    });

    it('says when nothing matches', () => {
      options.open();

      type('no such words');

      expect(view.root.querySelector('.iitc-options-nothing').textContent).to.equal('Nothing found');
    });

    it('leaves out the texts of hidden blocks', () => {
      options.register('window-hidden', {
        title: 'Hidden',
        blocks: [
          { type: 'text', text: 'Kiwis shown', visible: true },
          { type: 'text', text: 'Kiwis never', visible: false },
          { type: 'text', text: 'Kiwis not now', visible: () => false },
          { type: 'repeat', over: () => [], blocks: [{ type: 'text', text: 'Kiwis of an item', visible: (item) => item.shown }] },
        ],
      });
      options.open();

      type('kiwis');
      expect(navLink('window-hidden').querySelector('.iitc-options-found').textContent).to.equal('Kiwis shown · Kiwis of an item');
      forget('window-hidden');
    });

    it('finds the titles and texts of the sections extensions add', () => {
      options.extend('window-zeta', 'window-ext-search', { title: 'Platypus import', blocks: [{ type: 'text', text: 'Echidnas too' }] });
      options.open();

      type('platypus');
      expect(navTitles()).to.deep.equal(['Zeta']);
      expect(navLink('window-zeta').querySelector('.iitc-options-found').textContent).to.equal('Platypus import');

      type('echidnas');
      expect(navTitles()).to.deep.equal(['Zeta']);
      delete options._extensions['window-zeta'];
    });

    it('keeps the page shown while searching', () => {
      options.open('window-zeta');

      type('alpha');

      expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('Zeta');
    });

    const marked = () => [...view.root.querySelectorAll('.iitc-options-match')].map((element) => element.textContent);

    it('marks what the search found on the page shown, and nothing once it is cleared', () => {
      options.open('window-alpha');

      type('wombats');
      expect(marked()).to.deep.equal(['Wombats: 42 seen']);

      type('quokka');
      expect(marked()).to.have.lengthOf(1);
      expect(marked()[0]).to.include('Quokkas shown on the map');

      type('');
      expect(marked()).to.be.empty;
    });

    it('marks the matches on a page chosen from the list, and scrolls the first into view', () => {
      options.open();
      type('wombats');
      // jsdom does not scroll
      const proto = document.defaultView.HTMLElement.prototype;
      let scrolled;
      proto.scrollIntoView = function scrollIntoView() {
        scrolled = this;
      };

      try {
        click(navLink('window-alpha'));
      } finally {
        delete proto.scrollIntoView;
      }

      expect(marked()).to.deep.equal(['Wombats: 42 seen']);
      expect(scrolled.textContent).to.equal('Wombats: 42 seen');
    });

    it('clears the marks with Escape', () => {
      options.open('window-alpha');
      type('wombats');

      view.root.querySelector('.iitc-options-search').dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(marked()).to.be.empty;
    });
  });

  describe('focus', () => {
    let narrow;

    afterEach(() => {
      narrow?.remove();
      narrow = undefined;
    });

    // what the container query does to a narrow window
    const makeNarrow = () => {
      narrow = document.createElement('style');
      narrow.textContent = ".iitc-options[data-view='page'] > .iitc-options-nav, .iitc-options[data-view='list'] > .iitc-options-detail { display: none; }";
      document.head.append(narrow);
    };

    it('stays on the page chosen in the list, and on a page in the list when it is drawn again', () => {
      options.open();
      navLink('window-zeta').focus();

      click(navLink('window-zeta'));
      expect(document.activeElement).to.equal(navLink('window-zeta'));

      // a page registered draws the list again
      options.register('window-nav', { title: 'Nav', blocks: [] });
      forget('window-nav');
      expect(document.activeElement).to.equal(navLink('window-zeta'));
    });

    it('moves to the way back in a narrow window, and back to the page in the list', () => {
      makeNarrow();
      options.open();
      navLink('window-zeta').focus();

      click(navLink('window-zeta'));
      expect(document.activeElement).to.equal(view.root.querySelector('.iitc-options-back'));

      click(view.root.querySelector('.iitc-options-back'));
      expect(document.activeElement).to.equal(navLink('window-zeta'));
    });
  });

  describe('updates', () => {
    it('draws the page again when an option changes elsewhere', async () => {
      options.open('window-alpha');

      options.set('window-alpha.name', 'remote', { source: 'remote' });
      await settle();

      expect(view.root.querySelector('.iitc-options-text').textContent).to.equal('Name is remote');
    });

    it('draws the page again when an option of a section added to it changes elsewhere', async () => {
      options.register('window-extended', { title: 'Extended', blocks: [] });
      options.extend('window-extended', 'window-ext-remote', { title: 'Extra', blocks: [{ type: 'string', key: 'name', title: 'Name' }] });
      options.open('window-extended');

      options.set('window-ext-remote.name', 'remote', { source: 'remote' });
      await settle();

      expect(view.root.querySelector('.iitc-options-page input').value).to.equal('remote');
      forget('window-extended');
    });

    it('draws a section added to the page shown', async () => {
      options.register('window-extended-late', { title: 'Extended', blocks: [] });
      options.open('window-extended-late');

      options.extend('window-extended-late', 'window-ext-late', { title: 'Late section', blocks: [] });
      await settle();

      expect(view.root.querySelector('.iitc-options-page h3').textContent).to.equal('Late section');
      forget('window-extended-late');
    });

    it('lists a page registered while the window is open', () => {
      options.open();

      options.register('window-late', { title: 'Late', blocks: [] });

      expect(navTitles()).to.include('Late');
      forget('window-late');
    });

    it('follows a new title of the page shown', () => {
      options.register('window-renamed', { title: 'Old', blocks: [] });
      options.open('window-renamed');

      options.register('window-renamed', { title: 'New', blocks: [] });

      expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('New');
      forget('window-renamed');
    });

    it('leaves the page alone when an option of another page changes', async () => {
      options.open('window-alpha');
      const drawn = view.root.querySelector('.iitc-options-page');

      options.set('window-zeta.flag', true, { source: 'remote' });
      await settle();

      expect(view.root.querySelector('.iitc-options-page')).to.equal(drawn);
    });

    it('leaves the page alone when an option changes under a namespace that only starts like its own', async () => {
      options.register('window-nested', { title: 'Nested', namespace: 'window-alpha.sub', blocks: [{ type: 'boolean', key: 'flag' }] });
      options.open('window-alpha');
      const drawn = view.root.querySelector('.iitc-options-page');

      options.set('window-alpha.sub.flag', true, { source: 'remote' });
      await settle();

      expect(view.root.querySelector('.iitc-options-page')).to.equal(drawn);
      forget('window-nested');
    });

    it('draws the shown page again on refresh after the current task, and only that page', async () => {
      options.open('window-alpha');
      const drawn = view.root.querySelector('.iitc-options-page');

      options.refresh('window-zeta');
      await settle();
      expect(view.root.querySelector('.iitc-options-page')).to.equal(drawn);

      options.refresh('window-alpha');
      expect(view.root.querySelector('.iitc-options-page')).to.equal(drawn);
      await settle();
      expect(view.root.querySelector('.iitc-options-page')).to.not.equal(drawn);
    });
  });

  describe('toolbox shortcuts', () => {
    let replacedToolbox;

    beforeEach(() => {
      replacedToolbox = IITC.toolbox;
      const buttons = {};
      IITC.toolbox = {
        buttons,
        addButton: sinon.spy((button) => {
          buttons[button.id] = button;
        }),
        removeButton: (id) => delete buttons[id],
      };
    });

    afterEach(() => {
      IITC.toolbox = replacedToolbox;
      forget('window-shortcut', 'window-plain');
    });

    it('adds a button for a page that asks for one', () => {
      options.register('window-shortcut', { title: 'Shortcut', shortcut: { label: 'Shortcut Opt' }, blocks: [] });
      options.register('window-plain', { title: 'Plain', blocks: [] });

      expect(Object.keys(IITC.toolbox.buttons)).to.deep.equal(['options-shortcut-window-shortcut']);
      const button = IITC.toolbox.buttons['options-shortcut-window-shortcut'];
      expect(button).to.include({ label: 'Shortcut Opt' });

      button.action();
      expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('Shortcut');
    });

    it('names the button after the page by default', () => {
      options.register('window-shortcut', { title: 'Shortcut', shortcut: true, blocks: [] });

      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut'].label).to.equal('Shortcut');
    });

    it('passes the other arguments of the button through', () => {
      options.register('window-shortcut', { title: 'Shortcut', shortcut: { class: 'cursor_help', icon: 'info', title: 'More' }, blocks: [] });

      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut']).to.include({ label: 'Shortcut', class: 'cursor_help', icon: 'info', title: 'More' });
    });

    it('updates a button that shows state on refresh, and only when it changes', () => {
      let failed = false;
      options.register('window-shortcut', { title: 'Shortcut', shortcut: () => ({ class: failed ? 'error' : '' }), blocks: [] });
      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut'].class).to.equal('');

      IITC.toolbox.addButton.resetHistory();
      options.refresh('window-shortcut');
      expect(IITC.toolbox.addButton.called).to.be.false;

      failed = true;
      options.refresh('window-shortcut');
      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut'].class).to.equal('error');
      expect(IITC.toolbox.addButton.calledOnce).to.be.true;
    });

    it('drops the arguments a shortcut function no longer returns', () => {
      let titled = true;
      options.register('window-shortcut', { title: 'Shortcut', shortcut: () => (titled ? { title: 'a' } : {}), blocks: [] });

      titled = false;
      options.refresh('window-shortcut');

      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut']).to.not.have.property('title');
    });

    it('leaves out the button of a page whose shortcut fails', () => {
      sinon.stub(globalThis.log, 'warn');
      options.register('window-shortcut', {
        title: 'Shortcut',
        shortcut: () => {
          throw new Error('not ready');
        },
        blocks: [],
      });

      expect(IITC.toolbox.buttons).to.not.have.property('options-shortcut-window-shortcut');
    });

    it('removes and adds back the buttons with the option', () => {
      options.register('window-shortcut', { title: 'Shortcut', shortcut: true, blocks: [] });

      options.set('iitc.toolboxShortcuts', false);
      expect(IITC.toolbox.buttons).to.be.empty;

      // pages of other specs in this process may come back too
      options.set('iitc.toolboxShortcuts', true);
      expect(IITC.toolbox.buttons).to.have.property('options-shortcut-window-shortcut');
    });

    it('puts the access key of the page on its button, and in the tooltip', () => {
      options.register('window-shortcut', { title: 'Shortcut', accesskey: 's', shortcut: { title: 'More' }, blocks: [] });
      options.register('window-plain', { title: 'Plain', accesskey: 'p', shortcut: true, blocks: [] });

      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut']).to.include({ accesskey: 's', title: 'More [s]' });
      expect(IITC.toolbox.buttons['options-shortcut-window-plain']).to.include({ accesskey: 'p', title: '[p]' });
      expect(document.getElementById('options-access-key-window-shortcut')).to.be.null;
    });

    it('keeps the access key of a page working without its button', () => {
      options.register('window-shortcut', { title: 'Shortcut', accesskey: 's', shortcut: true, blocks: [] });
      options.register('window-plain', { title: 'Plain', accesskey: 'p', blocks: [] });

      options.set('iitc.toolboxShortcuts', false);
      const link = document.getElementById('options-access-key-window-shortcut');
      expect(link.accessKey).to.equal('s');
      expect(link.closest('.iitc-options-access-keys').getAttribute('aria-hidden')).to.equal('true');
      expect(document.getElementById('options-access-key-window-plain').accessKey).to.equal('p');

      click(link);
      expect(view.root.querySelector('.iitc-options-page-heading').textContent).to.equal('Shortcut');

      options.set('iitc.toolboxShortcuts', true);
      expect(document.getElementById('options-access-key-window-shortcut')).to.be.null;
      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut'].accesskey).to.equal('s');
    });

    it('tells the access key of a page in the list of pages', () => {
      options.register('window-shortcut', { title: 'Shortcut', accesskey: 's', blocks: [] });
      options.register('window-plain', { title: 'Plain', blocks: [] });

      options.open('window-shortcut');

      expect(navLink('window-shortcut').dataset.popover).to.equal('Access key [s]');
      expect(navLink('window-plain').hasAttribute('data-popover')).to.be.false;
    });

    it('tells no access key on a touch screen', () => {
      const replacedMatchMedia = window.matchMedia;
      window.matchMedia = (query) => ({ matches: query === '(hover: none)' });
      options.register('window-shortcut', { title: 'Shortcut', accesskey: 's', blocks: [] });

      options.open('window-shortcut');

      expect(navLink('window-shortcut').hasAttribute('data-popover')).to.be.false;
      expect(document.getElementById('options-access-key-window-shortcut').accessKey).to.equal('s');
      window.matchMedia = replacedMatchMedia;
    });

    it('drops the hidden link when the page no longer has an access key', () => {
      options.register('window-plain', { title: 'Plain', accesskey: 'p', blocks: [] });
      options.register('window-plain', { title: 'Plain', blocks: [] });

      expect(document.getElementById('options-access-key-window-plain')).to.be.null;
    });

    it('follows a new declaration of the page', () => {
      options.register('window-shortcut', { title: 'Shortcut', shortcut: true, blocks: [] });
      options.register('window-shortcut', { title: 'Renamed', shortcut: true, blocks: [] });
      expect(IITC.toolbox.buttons['options-shortcut-window-shortcut'].label).to.equal('Renamed');

      options.register('window-shortcut', { title: 'Renamed', blocks: [] });
      expect(IITC.toolbox.buttons).to.be.empty;
    });
  });

  describe('on a smartphone', () => {
    beforeEach(() => {
      IITC.utils.isSmartphone = () => true;
      sinon.stub(IITC.panes, 'show').callsFake((pane) => {
        IITC.panes.current = pane;
      });
    });

    it('opens the window as a dialog over the map, coming from another pane', () => {
      IITC.panes.current = 'info';

      options.open('window-zeta');

      expect(IITC.panes.show.calledOnceWith('map')).to.be.true;
      expect(dialogs).to.have.lengthOf(1);
      expect(view.root.dataset.view).to.equal('page');
    });

    it('leaves the search unfocused, so the keyboard stays closed', () => {
      // focuses the first field, as the dialog does
      const dialog = window.dialog;
      window.dialog = (options) => {
        const opened = dialog(options);
        options.html.querySelector('input').focus();
        return opened;
      };

      options.open();
      expect(document.activeElement).to.not.equal(view.root.querySelector('.iitc-options-search'));

      view.root.remove();
      view.dialog.options.closeCallback();
      IITC.utils.isSmartphone = () => false;
      options.open();
      expect(document.activeElement).to.equal(view.root.querySelector('.iitc-options-search'));
    });

    it('stays on the map when it is shown already', () => {
      IITC.panes.current = 'map';

      options.open();

      expect(IITC.panes.show.called).to.be.false;
      expect(dialogs).to.have.lengthOf(1);
    });
  });

  describe('the way in', () => {
    let replacedToolbox;
    let replacedGlobals;
    let panes;
    let show;
    let controls;

    const withPanes = (supported) => {
      window.useAppPanes = () => supported;
    };

    beforeEach(() => {
      replacedToolbox = IITC.toolbox;
      replacedGlobals = { L: globalThis.L, useAppPanes: window.useAppPanes };
      const buttons = {};
      IITC.toolbox = {
        buttons,
        addButton: sinon.spy((button) => {
          buttons[button.id] = button;
        }),
        removeButton: (id) => delete buttons[id],
      };
      // a Leaflet control that is only put into the page
      controls = [];
      globalThis.L = {
        ...replacedGlobals.L,
        DomEvent: { disableClickPropagation() {} },
        Control: {
          extend: (proto) =>
            class {
              addTo() {
                this.container = proto.onAdd();
                document.body.append(this.container);
                controls.push(this);
                return this;
              }
              remove() {
                this.container.remove();
                controls.splice(controls.indexOf(this), 1);
              }
            },
        },
      };
      panes = sinon.stub(IITC.panes, 'add').returns(true);
      show = sinon.stub(IITC.panes, 'show').callsFake((id) => {
        IITC.panes.current = id;
      });
      IITC.panes.current = 'map';
      view.paneAdded = false;
    });

    afterEach(() => {
      options.reset('iitc.optionsPane');
      IITC.toolbox = replacedToolbox;
      globalThis.L = replacedGlobals.L;
      window.useAppPanes = replacedGlobals.useAppPanes;
      view.mapButton?.remove();
      view.mapButton = null;
      view.paneAdded = false;
    });

    it('is a link in the toolbox of an app, when asked for', () => {
      withPanes(true);
      options.set('iitc.optionsPane', false);
      options._setupWindow();

      expect(IITC.toolbox.buttons['options-toolbox-link']).to.include({ label: 'Options' });
      expect(controls).to.have.lengthOf(0);
      expect(panes.called).to.be.false;
      IITC.toolbox.buttons['options-toolbox-link'].action();
      expect(show.called).to.be.false;
      expect(dialogs).to.have.lengthOf(1);
    });

    it('is a button under Layers where there are no panes, whatever the option', () => {
      withPanes(false);
      options.set('iitc.optionsPane', false);
      options._setupWindow();

      expect(IITC.toolbox.buttons).to.not.have.property('options-toolbox-link');
      expect(controls).to.have.lengthOf(1);
      expect(panes.called).to.be.false;
      click(controls[0].container.querySelector('a'));
      expect(dialogs).to.have.lengthOf(1);
    });

    it('lists the pages beside the button, with the pages of plugins loaded after it', () => {
      withPanes(false);
      options._setupWindow();
      options.register('window-late', { title: 'Late', blocks: [] });
      const container = controls[0].container;

      container.dispatchEvent(new document.defaultView.Event('pointerenter'));
      const items = [...container.querySelectorAll('.iitc-control-menu a')];
      expect(items.map((item) => item.textContent)).to.deep.equal(options._pageIds().map((pageId) => String(options._pages[pageId].title ?? pageId)));
      expect(items.map((item) => item.textContent)).to.include('Late');

      click(items.find((item) => item.textContent === 'Zeta'));
      expect(dialogs).to.have.lengthOf(1);
      expect(view.pageId).to.equal('window-zeta');
      forget('window-late');
    });

    it('keeps the menu item in focus when the focus moves into the menu', () => {
      withPanes(false);
      options._setupWindow();
      const container = controls[0].container;

      container.querySelector('a').focus();
      const item = container.querySelector('.iitc-control-menu a');
      item.focus();

      expect(container.querySelector('.iitc-control-menu a')).to.equal(item);
      expect(document.activeElement).to.equal(item);
    });

    it('is the panel of the app by default', () => {
      withPanes(true);
      options._setupWindow();

      expect(panes.calledOnceWith(sinon.match({ id: 'options', label: 'Options', icon: 'tune' }))).to.be.true;
      expect(controls).to.have.lengthOf(0);
    });

    it('swaps the pane for the toolbox link as the option changes', () => {
      withPanes(true);
      options._setupWindow();
      expect(IITC.toolbox.buttons).to.not.have.property('options-toolbox-link');

      options.set('iitc.optionsPane', false);
      expect(IITC.toolbox.buttons).to.have.property('options-toolbox-link');

      options.reset('iitc.optionsPane');
      expect(IITC.toolbox.buttons).to.not.have.property('options-toolbox-link');
      expect(controls).to.have.lengthOf(0);
    });

    it('adds the pane to the app once, also when it is taken back and chosen again', () => {
      withPanes(true);
      options.set('iitc.optionsPane', false);
      options._setupWindow();
      expect(panes.called).to.be.false;

      options.reset('iitc.optionsPane');
      options.set('iitc.optionsPane', false);
      options.reset('iitc.optionsPane');
      expect(panes.calledOnce).to.be.true;
    });

    it('opens the window over the map where there are no panes', () => {
      withPanes(false);

      expect(options.open()).to.be.true;

      expect(show.called).to.be.false;
      expect(dialogs).to.have.lengthOf(1);
    });
  });

  describe('in the pane of an app', () => {
    let replacedGlobals;
    const pane = () => document.querySelector('.iitc-pane');

    before(() => {
      // what showing a pane touches, when no other spec has loaded it
      IITC.chat ??= {};
      IITC.chat.getChannelDesc ??= () => null;
      IITC.popover ??= {};
      IITC.popover.close ??= () => {};
      IITC.statusbar ??= {};
      IITC.statusbar.show ??= () => {};
      IITC.statusbar.hide ??= () => {};
    });

    beforeEach(() => {
      replacedGlobals = { useAppPanes: window.useAppPanes, app: window.app };
      window.useAppPanes = () => true;
      window.app = { addPane() {} };
      IITC.utils.isSmartphone = () => true;
      document.body.insertAdjacentHTML('beforeend', '<div id="map"></div>');
      IITC.panes.show('map');
      // adds the pane for the first test, and it stays for the next ones
      options._setupWindow();
    });

    afterEach(() => {
      IITC.panes.show('map');
      document.getElementById('map').remove();
      Object.assign(window, replacedGlobals);
    });

    it('fills the pane with the window, without a dialog or a trip to the map', () => {
      IITC.panes.show('options');

      expect(dialogs).to.have.lengthOf(0);
      expect(pane().contains(view.root)).to.be.true;
      expect(view.root.dataset.view).to.equal('list');
      expect(IITC.panes.current).to.equal('options');
    });

    it('opens a page by showing the pane first', () => {
      expect(options.open('window-alpha')).to.be.true;

      expect(IITC.panes.current).to.equal('options');
      expect(view.pageId).to.equal('window-alpha');
      expect(view.root.dataset.view).to.equal('page');

      // another page while it is open stays in the pane
      const { root } = view;
      options.open('window-zeta');
      expect(view.root).to.equal(root);
      expect(view.pageId).to.equal('window-zeta');
    });

    it('opens the pane again on the list, with the page chosen last', () => {
      options.open('window-alpha');
      IITC.panes.show('map');
      expect(view.root).to.be.null;

      IITC.panes.show('options');

      expect(view.pageId).to.equal('window-alpha');
      expect(view.root.dataset.view).to.equal('list');
    });

    it('forgets the page asked for when another pane takes over', () => {
      const redirect = (pane) => {
        if (pane === 'options') IITC.panes.show('map');
      };
      IITC.hooks.on('paneChanged', redirect);
      options.open('window-alpha');
      IITC.hooks.off('paneChanged', redirect);

      IITC.panes.show('options');

      expect(view.root.dataset.view).to.equal('list');
    });

    it('opens in the pane again after its content was hidden', () => {
      options.open();
      IITC.panes.hideAll();

      options.open('window-alpha');

      expect(dialogs).to.have.lengthOf(0);
      expect(pane().contains(view.root)).to.be.true;
      expect(view.pageId).to.equal('window-alpha');
    });

    it('gives the pane the place of a dialog left open', () => {
      options.set('iitc.optionsPane', false);
      options.open();
      const dialog = view.dialog;
      // closes as the dialog does
      dialog.dialog = sinon.spy((action) => {
        if (action !== 'close') return;
        view.root.remove();
        dialog.options.closeCallback();
      });
      options.reset('iitc.optionsPane');

      options.open();

      expect(dialog.dialog.calledWith('close')).to.be.true;
      expect(pane().contains(view.root)).to.be.true;
    });
  });
});
