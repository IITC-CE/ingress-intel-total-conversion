import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../core/code/utils.js');
await import('../core/code/popover.js');
await import('../core/code/panes.js');

// read before any test shows a pane
const initialPane = IITC.panes.current;
const isDisplayed = (id) => document.getElementById(id).style.display !== 'none';

describe('IITC.panes', () => {
  let fire;

  before(() => {
    IITC.chat = IITC.chat || {};
    IITC.chat.getChannelDesc = IITC.chat.getChannelDesc || (() => null);
    IITC.chat.show = IITC.chat.show || (() => {});
    IITC.statusbar = IITC.statusbar || {};
    IITC.statusbar.show = IITC.statusbar.show || (() => {});
    IITC.statusbar.hide = IITC.statusbar.hide || (() => {});
    IITC.portal = IITC.portal || {};
    IITC.portal.display = IITC.portal.display || {};
    IITC.portal.display.resetScroll = IITC.portal.display.resetScroll || (() => {});
  });

  beforeEach(() => {
    document.body.innerHTML = [
      '<div id="chatcontrols"><a data-channel="map">map</a><a data-channel="info">info</a><a data-channel="all">all</a></div>',
      '<div id="map"></div>',
      '<div id="chat"></div><div id="chatinput"></div>',
      '<div id="scrollwrapper"></div>',
      '<div id="portal_highlight_select"></div><div id="farm_level_select"></div>',
    ].join('');
    IITC.panes.current = initialPane;
    fire = sinon.stub(IITC.hooks, 'fire');
    // the stock channels, so anything else falls through to the pane branches
    sinon.stub(IITC.chat, 'getChannelDesc').callsFake((id) => (id === 'all' ? { id: 'all' } : null));
    sinon.stub(IITC.chat, 'show');
  });

  afterEach(() => {
    document.body.innerHTML = '';
    sinon.restore();
  });

  describe('switching panes', () => {
    it('fires the hook with the current pane already set and the panes hidden, before the new pane shows', () => {
      IITC.panes.show('map');
      expect(fire.calledOnceWithExactly('paneChanged', 'map')).to.be.true;

      let seen;
      fire.callsFake((name, id) => {
        const map = document.getElementById('map');
        seen = { name, id, current: IITC.panes.current, map: map.style.visibility, info: isDisplayed('scrollwrapper') };
      });

      IITC.panes.show('info');

      expect(seen).to.deep.equal({ name: 'paneChanged', id: 'info', current: 'info', map: 'hidden', info: false });
      expect(isDisplayed('scrollwrapper')).to.be.true;
    });

    it('reveals the map pane and marks its tab', () => {
      const statusbarShow = sinon.spy(IITC.statusbar, 'show');

      IITC.panes.show('map');

      const map = document.getElementById('map');
      expect(map.style.visibility).to.equal('visible');
      expect(map.style.opacity).to.equal('1');
      expect(isDisplayed('portal_highlight_select')).to.be.true;
      expect(isDisplayed('farm_level_select')).to.be.true;
      expect(isDisplayed('scrollwrapper')).to.be.false;
      expect(statusbarShow.called).to.be.true;
      expect(document.querySelector('#chatcontrols .active').dataset.channel).to.equal('map');
    });

    it('reveals the info pane and moves the marker off the pane left behind', () => {
      // the sidebar scrolls only while it is visible
      let scrolledVisible;
      sinon.stub(IITC.portal.display, 'resetScroll').callsFake(() => {
        scrolledVisible = isDisplayed('scrollwrapper');
      });

      IITC.panes.show('map');
      IITC.panes.show('info');

      expect(scrolledVisible).to.be.true;
      expect(document.querySelectorAll('#chatcontrols .active')).to.have.length(1);
      expect(document.querySelector('#chatcontrols .active').dataset.channel).to.equal('info');
    });

    it('hides the pane left behind and hands a comm channel over to IITC.chat, which marks its own tab', () => {
      IITC.chat.show.callsFake(() => {
        document.getElementById('chat').style.display = '';
      });
      IITC.panes.show('map');

      IITC.panes.show('all');

      expect(IITC.chat.show.calledOnceWithExactly('all')).to.be.true;
      expect(isDisplayed('chat')).to.be.true;
      expect(document.getElementById('map').style.visibility).to.equal('hidden');
      expect(IITC.panes.current).to.equal('all');
      expect(fire.calledWithExactly('paneChanged', 'all')).to.be.true;
      expect(document.querySelector('#chatcontrols .active').dataset.channel).to.equal('map');
    });

    // the app switches to plugin panes by id, and those match neither a channel nor a built-in pane
    it('clears the view and announces a pane it has nothing to render for', () => {
      IITC.panes.show('map');

      IITC.panes.show('plugin-a');

      expect(document.getElementById('map').style.visibility).to.equal('hidden');
      expect(isDisplayed('scrollwrapper')).to.be.false;
      expect(fire.calledWithExactly('paneChanged', 'plugin-a')).to.be.true;
      expect(IITC.panes.current).to.equal('plugin-a');
      expect(IITC.chat.show.called).to.be.false;
      // the tab stays marked: IITC.chat reads the active channel from it
      expect(document.querySelector('#chatcontrols .active').dataset.channel).to.equal('map');
    });

    // a pane can be only a button in the app menu: its handler does the work and goes back to the map
    it('does not show a pane that a paneChanged handler has left', () => {
      fire.callsFake((name, id) => {
        if (id === 'info') IITC.panes.show('map');
      });

      IITC.panes.show('info');

      expect(isDisplayed('scrollwrapper')).to.be.false;
      expect(document.querySelector('#chatcontrols .active').dataset.channel).to.equal('map');
    });
  });

  describe('re-showing the current pane', () => {
    it('re-applies the pane without hiding anything or firing the hook again', () => {
      IITC.panes.show('map');
      fire.resetHistory();
      const statusbarHide = sinon.spy(IITC.statusbar, 'hide');
      const map = document.getElementById('map');
      map.style.visibility = 'hidden';
      map.style.opacity = '0';
      document.querySelector('#chatcontrols .active').classList.remove('active');

      IITC.panes.show('map');

      expect(statusbarHide.called).to.be.false;
      expect(fire.called).to.be.false;
      expect(map.style.visibility).to.equal('visible');
      expect(map.style.opacity).to.equal('1');
      expect(document.querySelector('#chatcontrols .active').dataset.channel).to.equal('map');
    });
  });

  describe('hideAll', () => {
    it('hides every pane, the status bar and an open popover', () => {
      const statusbarHide = sinon.spy(IITC.statusbar, 'hide');
      const popoverClose = sinon.spy(IITC.popover, 'close');

      IITC.panes.hideAll();

      ['chatcontrols', 'chat', 'chatinput', 'scrollwrapper', 'portal_highlight_select', 'farm_level_select'].forEach((id) => {
        expect(isDisplayed(id), id).to.be.false;
      });
      const map = document.getElementById('map');
      expect(map.style.visibility).to.equal('hidden');
      expect(map.style.opacity).to.equal('0');
      expect(map.style.display).to.equal(''); // the map must keep its size
      expect(statusbarHide.calledOnce).to.be.true;
      expect(popoverClose.calledOnce).to.be.true;
    });
  });

  // the app removes the highlighter list, and the farm level list belongs to a plugin
  describe('add', () => {
    let addPane;
    let previousApp;

    beforeEach(() => {
      previousApp = window.app;
      addPane = sinon.spy();
      window.app = { addPane };
      sinon.stub(window, 'useAppPanes').returns(true);
    });

    afterEach(() => {
      window.app = previousApp;
    });

    const paneElement = () => document.querySelector('.iitc-pane');

    it('adds the pane to the menu of the app, with an icon only when there is one', () => {
      expect(IITC.panes.add({ id: 'menu-icon', label: 'With icon', icon: 'list', render: () => '' })).to.be.true;
      expect(IITC.panes.add({ id: 'menu-no-icon', label: 'Without icon', render: () => '' })).to.be.true;

      expect(addPane.args).to.deep.equal([
        ['menu-icon', 'With icon', 'list'],
        ['menu-no-icon', 'Without icon'],
      ]);
    });

    it('returns false where the app has no panes', () => {
      window.useAppPanes.returns(false);

      expect(IITC.panes.add({ id: 'no-app', label: 'No app', render: () => '' })).to.be.false;
      expect(addPane.called).to.be.false;
    });

    it('refuses a pane without a required property or with an id in use', () => {
      const warn = sinon.stub(globalThis.log, 'warn');
      const pane = { id: 'taken', label: 'Taken', render: () => '' };
      IITC.panes.add(pane);
      addPane.resetHistory();

      [{ id: undefined }, { label: undefined }, { render: undefined }, { id: 'taken' }, { id: 'map' }, { id: 'info' }, { id: 'all' }].forEach((change, i) => {
        expect(IITC.panes.add({ ...pane, id: 'refused', ...change }), `case ${i}`).to.be.false;
      });

      expect(addPane.called).to.be.false;
      expect(warn.callCount).to.equal(7);
    });

    it('renders after the paneChanged handlers and removes the content when another pane shows', () => {
      const calls = [];
      fire.callsFake((name, id) => calls.push(id));
      IITC.panes.add({
        id: 'cycle',
        label: 'Cycle',
        render: () => {
          calls.push('render');
          return '<p id="cycle-content"></p>';
        },
        onHide: () => calls.push(`hide, content ${document.getElementById('cycle-content') ? 'present' : 'gone'}`),
      });

      IITC.panes.show('cycle');
      expect(paneElement().querySelector('#cycle-content')).to.be.ok;
      expect(document.getElementById('map').style.visibility).to.equal('hidden');
      IITC.panes.show('cycle');
      IITC.panes.show('map');

      expect(paneElement()).to.be.null;
      expect(calls).to.deep.equal(['cycle', 'render', 'hide, content present', 'map']);
    });

    it('takes an element or a jQuery object too, and keeps the handlers of one returned again', () => {
      const clicked = sinon.spy();
      const button = $('<button>').on('click', clicked);
      IITC.panes.add({ id: 'jquery', label: 'jQuery', render: () => button });
      IITC.panes.add({ id: 'element', label: 'Element', render: () => button[0] });

      ['jquery', 'element', 'jquery'].forEach((id) => {
        IITC.panes.show(id);
        paneElement().querySelector('button').click();
      });

      expect(clicked.callCount).to.equal(3);
    });

    it('shows no pane when render switches to another one', () => {
      IITC.panes.add({ id: 'action', label: 'Action', render: () => IITC.panes.show('map') });

      IITC.panes.show('action');

      expect(paneElement()).to.be.null;
      expect(IITC.panes.current).to.equal('map');
    });

    it('keeps one pane when render comes back to its own pane', () => {
      const render = sinon.stub().returns('');
      render.onFirstCall().callsFake(() => {
        IITC.panes.show('map');
        IITC.panes.show('returning');
        return '';
      });
      IITC.panes.add({ id: 'returning', label: 'Returning', render });

      IITC.panes.show('returning');

      expect(document.querySelectorAll('.iitc-pane')).to.have.length(1);
    });

    it('renders once when render shows its own pane again', () => {
      const render = sinon.stub().callsFake(() => {
        if (render.callCount < 5) IITC.panes.show('repeated');
        return '';
      });
      IITC.panes.add({ id: 'repeated', label: 'Repeated', render });

      IITC.panes.show('repeated');

      expect(render.callCount).to.equal(1);
      expect(paneElement()).to.be.ok;
    });

    it('announces only the pane that onHide switches to', () => {
      IITC.panes.add({ id: 'redirecting', label: 'Redirecting', render: () => '', onHide: () => IITC.panes.show('map') });
      IITC.panes.show('redirecting');
      fire.resetHistory();

      IITC.panes.show('info');

      expect(fire.args).to.deep.equal([['paneChanged', 'map']]);
      expect(isDisplayed('scrollwrapper')).to.be.false;
    });

    it('leaves a pane whose onHide fails', () => {
      const error = sinon.stub(globalThis.log, 'error');
      const onHide = () => {
        throw new Error('test');
      };
      IITC.panes.add({ id: 'failing', label: 'Failing', render: () => '', onHide });
      IITC.panes.show('failing');

      IITC.panes.show('map');

      expect(paneElement()).to.be.null;
      expect(document.getElementById('map').style.visibility).to.equal('visible');
      expect(error.calledOnce).to.be.true;
    });
  });

  it('keeps the legacy globals in step with the namespace', () => {
    expect(window.show).to.equal(IITC.panes.show);
    expect(window.hideall).to.equal(IITC.panes.hideAll);
    expect(window.currentPane).to.equal('');

    window.show('info');
    expect(window.currentPane).to.equal('info');

    window.currentPane = 'map';
    expect(IITC.panes.current).to.equal('map');
  });
});
