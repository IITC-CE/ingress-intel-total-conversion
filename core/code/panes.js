/* global IITC */

/**
 * Manages the display of different panes of the IITC interface.
 *
 * @memberof IITC
 * @namespace panes
 */
IITC.panes = {};

/**
 * Tracks the currently active pane.
 *
 * @memberof IITC.panes
 * @type {string}
 */
IITC.panes.current = '';

const setDisplayed = (ids, displayed) => {
  ids.forEach((id) => {
    const element = document.getElementById(id);
    if (element) element.style.display = displayed ? '' : 'none';
  });
};

// not display: none, the map must keep its size
const setMapVisible = (visible) => {
  const { style } = document.getElementById('map');
  style.visibility = visible ? 'visible' : 'hidden';
  style.opacity = visible ? '1' : '0';
};

/**
 * Marks a pane or chat channel as the active tab in the chat controls.
 *
 * @memberof IITC.panes
 * @inner
 * @private
 * @param {string} id - The ID of the pane.
 */
const setActiveTab = (id) => {
  document.querySelector('#chatcontrols .active')?.classList.remove('active');
  document.querySelector(`#chatcontrols a[data-channel='${id}']`)?.classList.add('active');
};

/**
 * Shows the elements a pane consists of and marks its tab in the chat controls.
 * A comm channel is handed over to IITC.chat, which renders and marks it itself.
 *
 * @memberof IITC.panes
 * @inner
 * @private
 * @param {string} id - The ID of the pane to apply.
 */
const applyPane = (id) => {
  if (IITC.chat.getChannelDesc(id)) {
    IITC.chat.show(id);
    return;
  }

  switch (id) {
    case 'map':
      setMapVisible(true);
      IITC.statusbar.show();
      setDisplayed(['portal_highlight_select', 'farm_level_select'], true);
      setActiveTab(id);
      break;
    case 'info':
      setDisplayed(['scrollwrapper'], true);
      IITC.portal.display.resetScroll();
      setActiveTab(id);
      break;
  }
};

/**
 * Shows a specified pane and hides others.
 *
 * @memberof IITC.panes
 * @param {string} id - The ID of the pane to show.
 */
IITC.panes.show = (id) => {
  const changed = IITC.panes.current !== id;
  IITC.panes.current = id;

  if (changed) {
    IITC.panes.hideAll();
    IITC.hooks.fire('paneChanged', id);
  }

  applyPane(id);
};

/**
 * Hides all panes and related elements.
 *
 * @memberof IITC.panes
 */
IITC.panes.hideAll = () => {
  setDisplayed(['chatcontrols', 'chat', 'chatinput', 'scrollwrapper', 'portal_highlight_select', 'farm_level_select'], false);
  IITC.statusbar.hide();
  setMapVisible(false);
  IITC.popover.close();
};

IITC.registerLegacyAliases(IITC.panes, {
  show: 'show',
  hideall: 'hideAll',
  currentPane: 'current',
});
