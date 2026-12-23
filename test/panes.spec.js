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
      // the tab stays marked: IITC.chat takes the channel to leave from it
      expect(document.querySelector('#chatcontrols .active').dataset.channel).to.equal('map');
    });

    // a pane can be only a button in the app menu: its handler does the work and goes back to the map
    it('lets a paneChanged handler of a plugin pane switch to another pane', () => {
      fire.callsFake((name, id) => {
        if (id === 'plugin-a') IITC.panes.show('map');
      });

      IITC.panes.show('plugin-a');

      expect(IITC.panes.current).to.equal('map');
      expect(document.getElementById('map').style.visibility).to.equal('visible');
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
