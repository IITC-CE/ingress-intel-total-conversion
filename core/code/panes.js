/* global IITC, log -- eslint */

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

// { render, onHide } of each added pane, by its id
const added = new Map();
// { element, onHide } of the added pane that is open now
let open = null;

const openPane = (id) => {
  const { render, onHide } = added.get(id);
  const element = document.createElement('div');
  element.className = 'iitc-pane';
  const pane = { element };
  open = pane;
  const content = render();
  // render can call IITC.panes.show
  if (open !== pane) return;

  pane.onHide = onHide;
  if (typeof content === 'string') element.innerHTML = content;
  else if (content) element.append(...(content instanceof jQuery ? content : [content]));
  document.body.append(element);
};

const closePane = () => {
  if (!open) return;
  const { element, onHide } = open;
  open = null;
  try {
    onHide?.();
  } catch (e) {
    log.error('panes: onHide failed', e);
  }
  // jQuery's remove would also drop the event handlers, and render can return the same element again
  element.remove();
};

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

  if (added.has(id)) {
    if (!open) openPane(id);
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
    // onHide of an added pane can switch to another pane
    if (IITC.panes.current !== id) return;
    IITC.hooks.fire('paneChanged', id);
    // a handler can switch to another pane
    if (IITC.panes.current !== id) return;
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
  closePane();
};

/**
 * Adds a full-screen pane to the menu of the app.
 *
 * Only the app on a smartphone has panes. Check this with `window.useAppPanes()`, and use a dialog elsewhere.
 *
 * `render` runs each time the user opens the pane. Its result is added to the page after that,
 * so in `render` look for elements inside the content and not in the document.
 * The content is removed when the user leaves the pane. To keep its state, return the same element each time.
 *
 * A menu item can also work as a button that opens no pane. Then `render` does the action,
 * calls `IITC.panes.show('map')` to go back to the map, and returns nothing.
 *
 * This replaces a direct call of `app.addPane` with a `paneChanged` handler. That way still works, but it is deprecated for plugins.
 *
 * @memberof IITC.panes
 * @param {Object} pane
 * @param {string} pane.id - Unique ID of the pane, for `IITC.panes.show` and the `paneChanged` hook.
 * @param {string} pane.label - Name of the pane in the menu.
 * @param {string} [pane.icon] - Material Symbols ligature name.
 * @param {function(): (string|Node|jQuery|undefined)} pane.render - Returns the content of the pane. A string is HTML.
 * @param {Function} [pane.onHide] - Called when the user leaves the pane, while its content is still on the page.
 * @returns {boolean} False if the pane is not added: no panes here, a missing property or an id in use.
 *
 * @example
 * if (window.useAppPanes()) {
 *   IITC.panes.add({ id: 'my-plugin', label: 'My plugin', icon: 'list', render: createList });
 * } else {
 *   IITC.toolbox.addButton({
 *     label: 'My plugin',
 *     action: () => window.dialog({ id: 'my-plugin', title: 'My plugin', html: createList() }),
 *   });
 * }
 */
IITC.panes.add = ({ id, label, icon, render, onHide }) => {
  if (!id || !label || typeof render !== 'function') {
    log.warn(`panes: could not add pane "${id}": id, label and render are required`);
    return false;
  }
  if (id === 'map' || id === 'info' || added.has(id) || IITC.chat.getChannelDesc(id)) {
    log.warn(`panes: could not add pane "${id}": the id is in use`);
    return false;
  }
  if (!window.useAppPanes()) return false;

  // without the third argument the app uses its default icon
  window.app.addPane(...(icon ? [id, label, icon] : [id, label]));
  added.set(id, { render, onHide });
  return true;
};

IITC.registerLegacyAliases(IITC.panes, {
  show: 'show',
  hideall: 'hideAll',
  currentPane: 'current',
});
