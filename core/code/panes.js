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

/**
 * Marks a pane or chat channel as the active tab in the chat controls.
 *
 * @memberof IITC.panes
 * @inner
 * @private
 * @param {string} id - The ID of the pane.
 */
const setActiveTab = function (id) {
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
const applyPane = function (id) {
  if (IITC.chat.getChannelDesc(id)) {
    IITC.chat.show(id);
    return;
  }

  switch (id) {
    case 'map':
      $('#map').css({ visibility: 'visible', opacity: '1' });
      IITC.statusbar.show();
      $('#portal_highlight_select').show();
      $('#farm_level_select').show();
      setActiveTab(id);
      break;
    case 'info':
      $('#scrollwrapper').show();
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
IITC.panes.show = function (id) {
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
IITC.panes.hideAll = function () {
  $('#chatcontrols, #chat, #chatinput, #scrollwrapper, #portal_highlight_select').hide();
  IITC.statusbar.hide();
  $('#farm_level_select').hide();
  $('#map').css({ visibility: 'hidden', opacity: '0' });
  IITC.popover.close();
};

IITC.registerLegacyAliases(IITC.panes, {
  show: 'show',
  hideall: 'hideAll',
  currentPane: 'current',
});
