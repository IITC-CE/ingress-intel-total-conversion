// @author         ZasoGD
// @name           Bookmarks for maps and portals
// @category       Controls
// @version        0.5.0
// @description    Save your favorite Maps and Portals and move the intel map with a click. Works with sync. Supports Multi-Project-Extension

/* exported setup, changelog --eslint */
/* global IITC, L, Sortable -- eslint */

var changelog = [
  {
    version: '0.5.0',
    changes: [
      'Register with the Sync plugin regardless of plugin load order',
      'Sync every Multi Projects Extension project, not just the default one',
      'Let deleted projects propagate through sync',
      'Draw icons from the bundled font',
    ],
  },
  { version: '0.4.7', changes: ['Fix data reset issue'] },
  {
    version: '0.4.6',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.4.5',
    changes: ['Simplying API for adding a new portal', 'Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.4.4',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
  {
    version: '0.4.3',
    changes: ['Extracted "formatDistance" function for global use'],
  },
];

/* **********************************************************************

  HOOKS:
  - pluginBkmrksEdit: fired when a bookmarks/folder is removed, added or sorted, also when a folder is opened/closed;
  - pluginBkmrksSyncEnd: fired when the sync is finished;

********************************************************************** */

// use own namespace for plugin
window.plugin.bookmarks = function () {};

window.plugin.bookmarks.SYNC_DELAY = 5000;

window.plugin.bookmarks.KEY_OTHER_BKMRK = 'idOthers';
window.plugin.bookmarks.KEY_STORAGE = 'plugin-bookmarks';
// MPE points KEY_STORAGE at the selected project, so the default one is kept separately
window.plugin.bookmarks.DEFAULT_KEY_STORAGE = 'plugin-bookmarks';
window.plugin.bookmarks.KEY_STATUS_BOX = 'plugin-bookmarks-box';

window.plugin.bookmarks.UPDATE_QUEUE = { key: 'plugin-bookmarks-queue', field: 'updateQueue' };
window.plugin.bookmarks.UPDATING_QUEUE = { key: 'plugin-bookmarks-updating-queue', field: 'updatingQueue' };

// bookmarks of the selected project, what the rest of the plugin reads
window.plugin.bookmarks.currentProject = {};
// every project's bookmarks, the map handed to sync: the name is also the Drive file name
window.plugin.bookmarks.SYNC_FIELD = 'bkmrksObj';
window.plugin.bookmarks.SYNC_KEY_DELIMITER = '|';
// deletion leaves this mark, so a device that still has the project drops it instead of pushing it back
window.plugin.bookmarks.DELETED_MARK = 'deleted';
// how long a mark is kept: long enough for every device to have synced at least once
window.plugin.bookmarks.DELETED_MARK_TTL = 30 * 24 * 60 * 60 * 1000;
window.plugin.bookmarks.bkmrksObj = {};
window.plugin.bookmarks.LIST_TYPES = ['portals', 'maps'];
window.plugin.bookmarks.emptyList = () => ({ [window.plugin.bookmarks.KEY_OTHER_BKMRK]: { label: 'Others', state: 1, bkmrk: {} } });
window.plugin.bookmarks.statusBox = {};
window.plugin.bookmarks.updateQueue = {};
window.plugin.bookmarks.updatingQueue = {};

window.plugin.bookmarks.IDcount = 0;

window.plugin.bookmarks.enableSync = false;

window.plugin.bookmarks.starLayers = {};
window.plugin.bookmarks.starLayerGroup = null;

window.plugin.bookmarks.isSmart = undefined;
// the element of the bookmarks box
window.plugin.bookmarks.box = null;

/** *******************************************************************************************************************/

// Generate an ID for the bookmark (date time + random number)
window.plugin.bookmarks.generateID = function () {
  var d = new Date();
  var ID = d.getTime().toString() + window.plugin.bookmarks.IDcount.toString() + (Math.floor(Math.random() * 99) + 1);
  window.plugin.bookmarks.IDcount++;
  ID = 'id' + ID.toString();
  return ID;
};

// Format the string
window.plugin.bookmarks.escapeHtml = function (text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/\//g, '&#47;')
    .replace(/\\/g, '&#92;');
};

// the text escapeHtml was given, for labels shown as text rather than as HTML
window.plugin.bookmarks.unescapeHtml = (html) =>
  html
    .replace(/&#92;/g, '\\')
    .replace(/&#47;/g, '/')
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');

window.plugin.bookmarks.escapeUnicode = function (str) {
  for (var result = '', index = 0, charCode; !isNaN((charCode = str.charCodeAt(index))); ) {
    if ((charCode & 127) === charCode) {
      result += str[index];
    } else {
      result += '\\u' + ('0000' + charCode.toString(16)).slice(-4);
    }
    index++;
  }
  return result;
};

// Update the localStorage
window.plugin.bookmarks.saveStorage = function () {
  localStorage[window.plugin.bookmarks.KEY_STORAGE] = JSON.stringify(window.plugin.bookmarks.currentProject);
  // the options page lists the folders
  IITC.options.refresh('bookmarks');
};

// Load the localStorage
window.plugin.bookmarks.loadStorage = function () {
  window.plugin.bookmarks.currentProject = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STORAGE]);
};

window.plugin.bookmarks.saveStorageBox = function () {
  localStorage[window.plugin.bookmarks.KEY_STATUS_BOX] = JSON.stringify(window.plugin.bookmarks.statusBox);
};

window.plugin.bookmarks.loadStorageBox = function () {
  window.plugin.bookmarks.statusBox = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STATUS_BOX]);
};

window.plugin.bookmarks.upgradeToNewStorage = function () {
  if (localStorage['plugin-bookmarks-portals-data'] && localStorage['plugin-bookmarks-maps-data']) {
    var oldStor_1 = JSON.parse(localStorage['plugin-bookmarks-maps-data']);
    var oldStor_2 = JSON.parse(localStorage['plugin-bookmarks-portals-data']);

    window.plugin.bookmarks.currentProject = {};
    window.plugin.bookmarks.currentProject.maps = oldStor_1.bkmrk_maps;
    window.plugin.bookmarks.currentProject.portals = oldStor_2.bkmrk_portals;
    window.plugin.bookmarks.saveStorage();

    localStorage.removeItem('plugin-bookmarks-maps-data');
    localStorage.removeItem('plugin-bookmarks-portals-data');
    localStorage.removeItem('plugin-bookmarks-status-box');
  }
};

window.plugin.bookmarks.createStorage = function () {
  if (!localStorage[window.plugin.bookmarks.KEY_STORAGE]) {
    window.plugin.bookmarks.currentProject = {};
    window.plugin.bookmarks.currentProject.maps = { idOthers: { label: 'Others', state: 1, bkmrk: {} } };
    window.plugin.bookmarks.currentProject.portals = { idOthers: { label: 'Others', state: 1, bkmrk: {} } };
    window.plugin.bookmarks.saveStorage();
  }
  if (!localStorage[window.plugin.bookmarks.KEY_STATUS_BOX]) {
    window.plugin.bookmarks.statusBox = {};
    window.plugin.bookmarks.statusBox.show = 1;
    window.plugin.bookmarks.statusBox.page = 0;
    window.plugin.bookmarks.statusBox.pos = { x: 100, y: 100 };
    window.plugin.bookmarks.saveStorageBox();
  }
};

window.plugin.bookmarks.refreshBkmrks = function () {
  window.plugin.bookmarks.loadStorage();
  // a closed pane draws the lists when it opens
  if (window.plugin.bookmarks.box?.isConnected) window.plugin.bookmarks.drawLists();
  window.plugin.bookmarks.updateStarPortal();
  // the options page lists the folders
  IITC.options.refresh('bookmarks');
};

/** *************************************************************************************************************************************************************/

// Show/hide the bookmarks box
window.plugin.bookmarks.switchStatusBkmrksBox = function (status) {
  var newStatus = status;

  if (newStatus === 'switch') {
    if (window.plugin.bookmarks.statusBox.show === 1) {
      newStatus = 0;
    } else {
      newStatus = 1;
    }
  }

  $(window.plugin.bookmarks.box).css('height', newStatus === 1 ? 'auto' : '0');
  window.plugin.bookmarks.updateBoxButton(newStatus === 1);

  window.plugin.bookmarks.statusBox['show'] = newStatus;
  window.plugin.bookmarks.saveStorageBox();
};

window.plugin.bookmarks.addBoxButton = function () {
  const BoxButton = L.Control.extend({
    options: { position: 'topright' },
    onAdd: () => {
      const container = L.DomUtil.create('div', 'iitc-control-button iitc-bookmarks-button');
      const button = L.DomUtil.create('a', '', container);
      button.href = '#';
      button.dataset.popover = 'Show the bookmarks [v]';
      button.setAttribute('role', 'button');
      button.setAttribute('aria-label', 'Bookmarks');
      const icon = L.DomUtil.create('iitc-icon', '', button);
      icon.setAttribute('fallback', '★');
      icon.textContent = 'bookmark';
      L.DomEvent.on(button, 'click', (event) => {
        L.DomEvent.preventDefault(event);
        window.plugin.bookmarks.switchStatusBkmrksBox(1);
      });
      L.DomEvent.disableClickPropagation(container);
      window.plugin.bookmarks.boxButton = container;
      window.plugin.bookmarks.updateBoxButton(window.plugin.bookmarks.statusBox.show === 1);
      return container;
    },
  });
  new BoxButton().addTo(window.map);
};

// A hidden link ignores its access key, so the minimize button holds it while the box is open
window.plugin.bookmarks.updateBoxButton = function (boxShown) {
  const container = window.plugin.bookmarks.boxButton;
  if (!container) return;
  container.style.display = boxShown ? 'none' : '';
  container.querySelector('a').accessKey = boxShown ? '' : 'v';
  const minimize = window.plugin.bookmarks.box.querySelector('#bookmarksMin');
  if (minimize) {
    minimize.accessKey = boxShown ? 'v' : '';
    minimize.dataset.popover = 'Minimize [v]';
  }
};

window.plugin.bookmarks.renderPane = function () {
  window.plugin.bookmarks.drawLists();
  window.plugin.bookmarks.updateStarPortal();
  return window.plugin.bookmarks.box;
};

// Switch list (maps/portals)
window.plugin.bookmarks.switchPageBkmrksBox = function (elem, page) {
  window.plugin.bookmarks.statusBox.page = page;
  window.plugin.bookmarks.saveStorageBox();

  const box = $(window.plugin.bookmarks.box);
  box.find('h5').removeClass('current');
  $(elem).addClass('current');

  var sectList = '#' + $(elem).attr('class').replace(' current', '');
  box.find('.bookmarkList').removeClass('current');
  box.find(sectList).addClass('current');
};

// Switch the status folder to open/close (in the localStorage)
window.plugin.bookmarks.openFolder = function (elem) {
  $(elem).parent().parent('li').toggleClass('open');

  var typeList = $(elem).parent().parent().parent().parent('div').attr('id').replace('bkmrk_', '');
  var ID = $(elem).parent().parent('li').attr('id');

  var newFlag;
  var flag = window.plugin.bookmarks.currentProject[typeList][ID]['state'];
  if (flag) {
    newFlag = 0;
  } else if (!flag) {
    newFlag = 1;
  }

  window.plugin.bookmarks.currentProject[typeList][ID]['state'] = newFlag;
  window.plugin.bookmarks.saveStorage();
  IITC.hooks.fire('pluginBkmrksEdit', { target: 'folder', action: newFlag ? 'open' : 'close', id: ID });
};

// Draw the lists of maps and portals anew
window.plugin.bookmarks.drawLists = function () {
  $(window.plugin.bookmarks.box).find('.bookmarkList > ul').remove();
  window.plugin.bookmarks.loadList('maps');
  window.plugin.bookmarks.loadList('portals');
  window.plugin.bookmarks.makeListsSortable();
};

// Load the HTML bookmarks
window.plugin.bookmarks.loadList = function (typeList) {
  var element = '';
  var elementTemp = '';
  var elementExc = '';
  var returnToMap = '';

  if (window.plugin.bookmarks.isSmart) {
    returnToMap = "IITC.panes.show('map');";
  }

  // For each folder
  var list = window.plugin.bookmarks.currentProject[typeList];

  for (var idFolders in list) {
    var folders = list[idFolders];
    var active = '';

    // Create a label and a anchor for the sortable
    var folderDelete =
      '<span class="folderLabel"><a class="bookmarksRemoveFrom" onclick="window.plugin.bookmarks.removeElement(this, \'folder\');return false;" data-popover="Remove this folder" aria-label="Remove this folder"><iitc-icon fallback="X">close</iitc-icon></a>';
    var folderName =
      '<a class="bookmarksAnchor" onclick="window.plugin.bookmarks.openFolder(this);return false"><span></span>' + folders['label'] + '</a></span>'; // <span><span></span></span>';
    var folderLabel = folderDelete + folderName;

    if (folders['state']) {
      active = ' open';
    }
    if (idFolders === window.plugin.bookmarks.KEY_OTHER_BKMRK) {
      folderLabel = '';
      active = ' othersBookmarks open';
    }
    // Create a folder
    elementTemp = `<li class="bookmarkFolder${active}" id="${idFolders}">${folderLabel}<ul>`;

    // For each bookmark
    var fold = folders['bkmrk'];
    for (var idBkmrk in fold) {
      var btn_link;
      var btn_remove = `<a class="bookmarksRemoveFrom" onclick="window.plugin.bookmarks.removeElement(this, '${typeList}');return false;" data-popover="Remove from bookmarks" aria-label="Remove from bookmarks"><iitc-icon fallback="X">close</iitc-icon></a>`;

      var btn_move = '';
      if (window.plugin.bookmarks.isSmart) {
        btn_move = `<a class="bookmarksMoveIn" onclick="window.plugin.bookmarks.dialogMobileSort('${typeList}', this);return false;">=</a>`;
      }

      var bkmrk = fold[idBkmrk];
      var label = bkmrk['label'];
      var latlng = bkmrk['latlng'];

      // If it's a map
      if (typeList === 'maps') {
        if (bkmrk['label'] === '') {
          label = bkmrk['latlng'] + ' [' + bkmrk['z'] + ']';
        }
        btn_link = `<a class="bookmarksLink" onclick="${returnToMap}window.map.setView([${latlng}], ${bkmrk['z']});return false;">${label}</a>`;
      }
      // If it's a portal
      else if (typeList === 'portals') {
        var guid = bkmrk['guid'];
        const bookmarks_onclick = `$('a.bookmarksLink.selected').removeClass('selected');${returnToMap}IITC.portal.zoomToAndShow('${guid}', [${latlng}]);return false;`;
        btn_link = `<a class="bookmarksLink" onclick="${bookmarks_onclick}">${label}</a>`;
      }
      // Create the bookmark
      elementTemp += '<li class="bkmrk" id="' + idBkmrk + '">' + btn_remove + btn_move + btn_link + '</li>';
    }
    elementTemp += '</li></ul>';

    // Add folder 'Others' in last position
    if (idFolders !== window.plugin.bookmarks.KEY_OTHER_BKMRK) {
      element += elementTemp;
    } else {
      elementExc = elementTemp;
    }
  }
  element += elementExc;
  element = '<ul>' + element + '</ul>';

  // Append all folders and bookmarks
  $(window.plugin.bookmarks.box)
    .find('#bkmrk_' + typeList)
    .append(element);
};

/** *************************************************************************************************************************************************************/

window.plugin.bookmarks.findByGuid = function (guid) {
  var list = window.plugin.bookmarks.currentProject['portals'];

  for (var idFolders in list) {
    for (var idBkmrk in list[idFolders]['bkmrk']) {
      var portalGuid = list[idFolders]['bkmrk'][idBkmrk]['guid'];
      if (guid === portalGuid) {
        return { id_folder: idFolders, id_bookmark: idBkmrk };
      }
    }
  }
};

// Append a 'star' flag in sidebar.
window.plugin.bookmarks.onPortalSelectedPending = false;
window.plugin.bookmarks.onPortalSelected = function () {
  $('.bkmrksStar').remove();

  if (window.selectedPortal === null) return;

  if (!window.plugin.bookmarks.onPortalSelectedPending) {
    window.plugin.bookmarks.onPortalSelectedPending = true;

    setTimeout(function () {
      // the sidebar is constructed after firing the hook
      window.plugin.bookmarks.onPortalSelectedPending = false;

      $('.bkmrksStar').remove();

      if (typeof Storage === 'undefined') {
        $('#portaldetails > .imgpreview').after(window.plugin.bookmarks.htmlDisabledMessage);
        return;
      }

      // Prepend a star to mobile status-bar
      if (window.plugin.bookmarks.isSmart) {
        $('#updatestatus').prepend(window.plugin.bookmarks.htmlStar);
        $('#updatestatus .bkmrksStar').removeAttr('data-popover');
      }

      $('#portaldetails > h3.title').prepend(window.plugin.bookmarks.htmlStar);
      window.plugin.bookmarks.updateStarPortal();
    }, 0);
  }
};

// Update the status of the star (when a portal is selected from the map/bookmarks-list)
window.plugin.bookmarks.updateStarPortal = function () {
  var guid = window.selectedPortal;
  $('.bkmrksStar').removeClass('favorite');
  const box = $(window.plugin.bookmarks.box);
  box.find('.bkmrk a.bookmarksLink.selected').removeClass('selected');

  // If current portal is into bookmarks: select bookmark portal from portals list and select the star
  if (localStorage[window.plugin.bookmarks.KEY_STORAGE].search(guid) !== -1) {
    var bkmrkData = window.plugin.bookmarks.findByGuid(guid);
    if (bkmrkData) {
      box.find('.bkmrk#' + bkmrkData['id_bookmark'] + ' a.bookmarksLink').addClass('selected');
      $('.bkmrksStar').addClass('favorite');
    }
  }
};

// Switch the status of the star
window.plugin.bookmarks.switchStarPortal = function (guid) {
  if (guid === undefined) guid = window.selectedPortal;

  // If portal is saved in bookmarks: Remove this bookmark
  var bkmrkData = window.plugin.bookmarks.findByGuid(guid);
  if (bkmrkData) {
    var list = window.plugin.bookmarks.currentProject['portals'];
    delete list[bkmrkData['id_folder']]['bkmrk'][bkmrkData['id_bookmark']];
    $(window.plugin.bookmarks.box)
      .find('.bkmrk#' + bkmrkData['id_bookmark'])
      .remove();

    window.plugin.bookmarks.saveStorage();
    window.plugin.bookmarks.updateStarPortal();

    IITC.hooks.fire('pluginBkmrksEdit', { target: 'portal', action: 'remove', folder: bkmrkData['id_folder'], id: bkmrkData['id_bookmark'], guid: guid });
    console.log('BOOKMARKS: removed portal (' + bkmrkData['id_bookmark'] + ' situated in ' + bkmrkData['id_folder'] + ' folder)');
  }
  // If portal isn't saved in bookmarks: Add this bookmark
  else {
    window.plugin.bookmarks.addPortalBookmarkByGuid(guid, true);
  }
};

/**
 * Adds a portal to the default bookmark folder.
 *
 * @param {L.circleMarker} marker - As enhanced when added to
 * window.portals.
 * @param {boolean} doPostProcess - Whether additional post-processing
 * should be done after the bookmark was added.  E.g., saving to local
 * storage, refreshing the widget, and running hooks.  If part of a batch
 * update, this should probably be false.
 */
window.plugin.bookmarks.addPortalBookmarkByMarker = function (marker, doPostProcess) {
  const guid = marker.options.guid;
  const label = marker.options.data.title;
  const ll = marker.getLatLng();
  const latlng = `${ll.lat},${ll.lng}`;
  const ID = window.plugin.bookmarks.generateID();

  window.plugin.bookmarks.currentProject['portals'][window.plugin.bookmarks.KEY_OTHER_BKMRK]['bkmrk'][ID] = {
    guid: guid,
    latlng: latlng,
    label: label,
  };

  if (doPostProcess) {
    window.plugin.bookmarks.saveStorage();
    window.plugin.bookmarks.refreshBkmrks();
    IITC.hooks.fire('pluginBkmrksEdit', {
      target: 'portal',
      action: 'add',
      id: ID,
      guid: guid,
    });
    console.log(`BOOKMARKS: added portal ${ID}`);
  }
};

/**
 * Adds a portal to the default bookmark folder.
 *
 * @param {string} guid - The GUID of the portal.
 * @param {boolean} doPostProcess - Whether additional post processing
 * should be done after the bookmark was added.  E.g., saving to local
 * storage, refreshing the widget, and running hooks.  If part of a batch
 * update, this should probably be false.
 * @throws {Error} - If guid does not exist in window.portals.
 */
window.plugin.bookmarks.addPortalBookmarkByGuid = function (guid, doPostProcess) {
  const marker = window.portals[guid];
  if (marker) {
    window.plugin.bookmarks.addPortalBookmarkByMarker(marker, doPostProcess);
  } else {
    throw new Error(`Could not find portal information for guid "${guid}"`);
  }
};

/**
 * Adds a portal to the default bookmark folder.
 *
 * The window.plugin.bookmarks.addPortalBookmarkBy{Guid,Marker}() functions
 * should be used for new code.
 *
 * @deprecated
 * @param {string} guid - The GUID of the portal.
 * @param {string} latlng - 'lat,lng' for the portal.
 * @param {string} label - The title of the portal.  Typically this is the
 * same value as the options.data.title property from the appropriate
 * window.portals entry, though nothing enforces this.
 */
window.plugin.bookmarks.addPortalBookmark = function (guid, latlng, label) {
  var ID = window.plugin.bookmarks.generateID();

  // Add bookmark in the localStorage
  window.plugin.bookmarks.currentProject['portals'][window.plugin.bookmarks.KEY_OTHER_BKMRK]['bkmrk'][ID] = { guid: guid, latlng: latlng, label: label };

  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  IITC.hooks.fire('pluginBkmrksEdit', { target: 'portal', action: 'add', id: ID, guid: guid });
  console.log('BOOKMARKS: added portal ' + ID);
};

// Add BOOKMARK/FOLDER
window.plugin.bookmarks.addElement = function (elem, type) {
  var ID = window.plugin.bookmarks.generateID();
  var typeList = $(elem).parent().parent('div').attr('id');

  // Get the label | Convert some characters | Set the input (empty)
  const input = $(window.plugin.bookmarks.box).find(`#${typeList} .addForm input`);
  var label = input.val();
  label = window.plugin.bookmarks.escapeHtml(label);
  input.val('');

  // Add a map
  if (type === 'map') {
    // Get the coordinates and zoom
    var c = window.map.getCenter();
    var lat = Math.round(c.lat * 1e6) / 1e6;
    var lng = Math.round(c.lng * 1e6) / 1e6;
    var latlng = lat + ',' + lng;
    var zoom = parseInt(window.map.getZoom());
    // Add bookmark in the localStorage
    window.plugin.bookmarks.currentProject['maps'][window.plugin.bookmarks.KEY_OTHER_BKMRK]['bkmrk'][ID] = { label: label, latlng: latlng, z: zoom };
  } else {
    if (label === '') {
      label = 'Folder';
    }
    var short_type = typeList.replace('bkmrk_', '');
    // Add new folder in the localStorage
    window.plugin.bookmarks.currentProject[short_type][ID] = { label: label, state: 1, bkmrk: {} };
  }
  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  IITC.hooks.fire('pluginBkmrksEdit', { target: type, action: 'add', id: ID });
  console.log('BOOKMARKS: added ' + type + ' ' + ID);
};

// Remove BOOKMARK/FOLDER
window.plugin.bookmarks.removeElement = function (elem, type) {
  if (type === 'maps' || type === 'portals') {
    const typeList = $(elem).parent().parent().parent().parent().parent('div').attr('id');
    const ID = $(elem).parent('li').attr('id');
    var IDfold = $(elem).parent().parent().parent('li').attr('id');
    var guid = window.plugin.bookmarks.currentProject[typeList.replace('bkmrk_', '')][IDfold]['bkmrk'][ID].guid;

    delete window.plugin.bookmarks.currentProject[typeList.replace('bkmrk_', '')][IDfold]['bkmrk'][ID];
    $(elem).parent('li').remove();

    if (type === 'portals') {
      window.plugin.bookmarks.updateStarPortal();
      window.plugin.bookmarks.saveStorage();

      IITC.hooks.fire('pluginBkmrksEdit', { target: 'portal', action: 'remove', folder: IDfold, id: ID, guid: guid });
      console.log('BOOKMARKS: removed portal (' + ID + ' situated in ' + IDfold + ' folder)');
    } else {
      window.plugin.bookmarks.saveStorage();
      IITC.hooks.fire('pluginBkmrksEdit', { target: 'map', action: 'remove', id: ID });
      console.log('BOOKMARKS: removed map ' + ID);
    }
  } else if (type === 'folder') {
    const typeList = $(elem).parent().parent().parent().parent('div').attr('id');
    const ID = $(elem).parent().parent('li').attr('id');

    delete window.plugin.bookmarks.currentProject[typeList.replace('bkmrk_', '')][ID];
    $(elem).parent().parent('li').remove();
    window.plugin.bookmarks.saveStorage();
    window.plugin.bookmarks.updateStarPortal();
    IITC.hooks.fire('pluginBkmrksEdit', { target: 'folder', action: 'remove', id: ID });
    console.log('BOOKMARKS: removed folder ' + ID);
  }
};

window.plugin.bookmarks.deleteMode = function () {
  $(window.plugin.bookmarks.box).removeClass('moveMode').toggleClass('deleteMode');
};

window.plugin.bookmarks.moveMode = function () {
  $(window.plugin.bookmarks.box).removeClass('deleteMode').toggleClass('moveMode');
};

window.plugin.bookmarks.mobileSortIDb = '';
window.plugin.bookmarks.mobileSortIDf = '';
window.plugin.bookmarks.dialogMobileSort = function (type, elem) {
  window.plugin.bookmarks.mobileSortIDb = $(elem).parent('li.bkmrk').attr('id');
  window.plugin.bookmarks.mobileSortIDf = $(elem).parent('li.bkmrk').parent('ul').parent('li.bookmarkFolder').attr('id');

  if (type === 'maps') {
    type = 1;
  } else if (type === 'portals') {
    type = 2;
  }

  window.dialog({
    html: window.plugin.bookmarks.dialogLoadListFolders('bookmarksDialogMobileSort', 'window.plugin.bookmarks.mobileSort', true, type),
    dialogClass: 'ui-dialog-bkmrksSet-copy',
    id: 'plugin-bookmarks-move-bookmark',
    title: 'Bookmarks - Move Bookmark',
  });
};

window.plugin.bookmarks.mobileSort = function (elem) {
  var type = $(elem).data('type');
  var idBkmrk = window.plugin.bookmarks.mobileSortIDb;
  var newFold = $(elem).data('id');
  var oldFold = window.plugin.bookmarks.mobileSortIDf;

  var Bkmrk = window.plugin.bookmarks.currentProject[type][oldFold].bkmrk[idBkmrk];

  delete window.plugin.bookmarks.currentProject[type][oldFold].bkmrk[idBkmrk];

  window.plugin.bookmarks.currentProject[type][newFold].bkmrk[idBkmrk] = Bkmrk;

  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  IITC.hooks.fire('pluginBkmrksEdit', { target: 'bookmarks', action: 'sort' });
  window.plugin.bookmarks.mobileSortIDf = newFold;
  console.log(`Move Bookmarks ${type} ID:${idBkmrk} from folder ID:${oldFold} to folder ID:${newFold}`);
};

window.plugin.bookmarks.onSearch = function (query) {
  var term = query.term.toLowerCase();

  $.each(window.plugin.bookmarks.currentProject.maps, function (id, folder) {
    $.each(folder.bkmrk, function (id, bookmark) {
      if (bookmark.label.toLowerCase().indexOf(term) === -1) return;

      query.addResult({
        title: window.escapeHtmlSpecialChars(bookmark.label),
        description: `Map in folder "${window.escapeHtmlSpecialChars(folder.label)}"`,
        icon: '@include_img:images/icon-bookmark-map.png@',
        position: new L.LatLng(...bookmark.latlng.split(',')),
        zoom: bookmark.z,
        onSelected: window.plugin.bookmarks.onSearchResultSelected,
      });
    });
  });

  $.each(window.plugin.bookmarks.currentProject.portals, function (id, folder) {
    $.each(folder.bkmrk, function (id, bookmark) {
      if (bookmark.label.toLowerCase().indexOf(term) === -1) return;

      query.addResult({
        title: window.escapeHtmlSpecialChars(bookmark.label),
        description: `Bookmark in folder "${window.escapeHtmlSpecialChars(folder.label)}"`,
        icon: '@include_img:images/icon-bookmark.png@',
        position: new L.LatLng(...bookmark.latlng.split(',')),
        guid: bookmark.guid,
        onSelected: window.plugin.bookmarks.onSearchResultSelected,
      });
    });
  });
};

window.plugin.bookmarks.onSearchResultSelected = function (result, event) {
  if (result.guid) {
    // portal
    var guid = result.guid;
    if (event.type === 'dblclick') IITC.portal.zoomToAndShow(guid, result.position);
    else if (window.portals[guid]) IITC.portal.display.renderDetails(guid);
    else IITC.portal.selectByLatLng(result.position);
  } else if (result.zoom) {
    // map
    window.map.setView(result.position, result.zoom);
  }
  return true; // prevent default behavior
};

/** *************************************************************************************************************************************************************/

// Saved the new sort of the folders (in the localStorage)
window.plugin.bookmarks.sortFolder = function (typeList) {
  var keyType = typeList.replace('bkmrk_', '');
  const box = $(window.plugin.bookmarks.box);

  var newArr = {};
  box.find(`#${typeList} li.bookmarkFolder`).each(function () {
    var idFold = $(this).attr('id');
    newArr[idFold] = window.plugin.bookmarks.currentProject[keyType][idFold];
  });
  window.plugin.bookmarks.currentProject[keyType] = newArr;
  window.plugin.bookmarks.saveStorage();

  IITC.hooks.fire('pluginBkmrksEdit', { target: 'folder', action: 'sort' });
  console.log('BOOKMARKS: sorted folder');
};

// Saved the new sort of the bookmarks (in the localStorage)
window.plugin.bookmarks.sortBookmark = function (typeList) {
  var keyType = typeList.replace('bkmrk_', '');
  const box = $(window.plugin.bookmarks.box);
  var newArr = {};

  box.find(`#${typeList} li.bookmarkFolder`).each(function () {
    var idFold = $(this).attr('id');
    newArr[idFold] = window.plugin.bookmarks.currentProject[keyType][idFold];
    newArr[idFold].bkmrk = {};
  });

  box.find(`#${typeList} li.bkmrk`).each(function () {
    window.plugin.bookmarks.loadStorage();

    var idFold = $(this).parent().parent('li').attr('id');
    var id = $(this).attr('id');

    var list = window.plugin.bookmarks.currentProject[keyType];
    for (var idFoldersOrigin in list) {
      for (var idBkmrk in list[idFoldersOrigin]['bkmrk']) {
        if (idBkmrk === id) {
          newArr[idFold].bkmrk[id] = window.plugin.bookmarks.currentProject[keyType][idFoldersOrigin].bkmrk[id];
        }
      }
    }
  });
  window.plugin.bookmarks.currentProject[keyType] = newArr;
  window.plugin.bookmarks.saveStorage();
  IITC.hooks.fire('pluginBkmrksEdit', { target: 'bookmarks', action: 'sort' });
  console.log('BOOKMARKS: sorted bookmark (portal/map)');
};

// the sortable lists of the folders drawn last
let sortables = [];

window.plugin.bookmarks.destroySortables = function () {
  for (const sortable of sortables) sortable.destroy();
  sortables = [];
};

/**
 * Lets the folders, and the bookmarks within and between them, be put in order by dragging
 */
window.plugin.bookmarks.makeListsSortable = function () {
  window.plugin.bookmarks.destroySortables();
  // on a touch screen an item is pressed for a while before it moves, so that the list still scrolls
  const options = { ghostClass: 'sortable-placeholder', animation: 100, delay: 200, delayOnTouchOnly: true };

  for (const list of window.plugin.bookmarks.box.querySelectorAll('.bookmarkList')) {
    const folders = list.querySelector(':scope > ul');
    sortables.push(
      new Sortable(folders, {
        ...options,
        draggable: 'li.bookmarkFolder:not(.othersBookmarks)',
        handle: '.bookmarksAnchor',
        onUpdate: () => window.plugin.bookmarks.sortFolder(list.id),
      })
    );

    for (const bookmarks of folders.querySelectorAll(':scope > li > ul')) {
      sortables.push(
        new Sortable(bookmarks, {
          ...options,
          group: list.id,
          draggable: 'li.bkmrk',
          handle: '.bookmarksLink',
          onEnd: (evt) => {
            if (evt.from !== evt.to || evt.oldIndex !== evt.newIndex) window.plugin.bookmarks.sortBookmark(list.id);
          },
        })
      );
    }
  }
};

/**
 * @deprecated use `window.plugin.bookmarks.makeListsSortable` instead
 */
window.plugin.bookmarks.jquerySortableScript = window.plugin.bookmarks.makeListsSortable;

/** ************************************************************************************************************************************************************/
/** OPTIONS ****************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
/**
 * Opens the plugin's page of the options window, which replaces the options dialog
 *
 * @deprecated use `IITC.options.open('bookmarks')` instead
 */
window.plugin.bookmarks.manualOpt = () => IITC.options.open('bookmarks');

// the stored bookmarks, with characters beyond ASCII escaped, for an export
window.plugin.bookmarks.exportData = () => window.plugin.bookmarks.escapeUnicode(localStorage.getItem(window.plugin.bookmarks.KEY_STORAGE));

window.plugin.bookmarks.optExport = function () {
  IITC.utils.exportFile(window.plugin.bookmarks.exportData(), 'IITC-bookmarks.json', 'application/json');
};

/**
 * Replaces all bookmarks with exported ones
 *
 * @param {string} text - Bookmarks as exported
 * @returns {string} What was imported
 * @throws {Error} When the text is not bookmarks
 */
window.plugin.bookmarks.importData = (text) => {
  let data;
  try {
    data = JSON.parse(text); // try to parse JSON first
  } catch (e) {
    console.warn('BOOKMARKS: failed to import data: ' + e);
    throw new Error('These are not bookmarks');
  }
  // stored as is, so anything else would break the plugin on the next load
  const isList = (list) => list !== null && typeof list === 'object' && !Array.isArray(list);
  if (!isList(data) || !isList(data.maps) || !isList(data.portals)) throw new Error('These are not bookmarks');
  localStorage.setItem(window.plugin.bookmarks.KEY_STORAGE, text);
  window.plugin.bookmarks.refreshBkmrks();
  IITC.hooks.fire('pluginBkmrksEdit', { target: 'all', action: 'import' });
  console.log('BOOKMARKS: reset and imported bookmarks');
  return 'Imported bookmarks';
};

/**
 * Lets the user pick a file of bookmarks, which replace all bookmarks
 *
 * @returns {Promise<string|undefined>} What was imported, undefined when no file was picked
 */
window.plugin.bookmarks.optImport = async () => {
  const [file] = await IITC.utils.importFile({ accept: 'application/json' });
  return file ? window.plugin.bookmarks.importData(file.text) : undefined;
};

window.plugin.bookmarks.optReset = function () {
  var promptAction = confirm('All bookmarks will be deleted. Are you sure?', '');
  if (promptAction) {
    delete localStorage[window.plugin.bookmarks.KEY_STORAGE];
    window.plugin.bookmarks.createStorage();
    window.plugin.bookmarks.loadStorage();
    window.plugin.bookmarks.refreshBkmrks();
    IITC.hooks.fire('pluginBkmrksEdit', { target: 'all', action: 'reset' });
    console.log('BOOKMARKS: reset all bookmarks');
    return 'Deleted all bookmarks';
  }
  return undefined;
};

// keeps or resets the position of the bookmarks box; the box is on the desktop only
window.plugin.bookmarks.optBox = function (command) {
  if (!window.isApp) {
    switch (command) {
      case 'save':
        var boxX = parseInt($(window.plugin.bookmarks.box).css('top'));
        var boxY = parseInt($(window.plugin.bookmarks.box).css('left'));
        window.plugin.bookmarks.statusBox.pos = { x: boxX, y: boxY };
        window.plugin.bookmarks.saveStorageBox();
        return 'Position saved';
      case 'reset':
        $(window.plugin.bookmarks.box).css({ top: 100, left: 100 });
        window.plugin.bookmarks.optBox('save');
        return 'Position reset';
    }
  } else {
    throw new Error('Only on IITC for desktop');
  }
  return undefined;
};

window.plugin.bookmarks.dialogLoadListFolders = function (idBox, clickAction, showOthersF, scanType /* 0 = maps&portals; 1 = maps; 2 = portals*/) {
  var list = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STORAGE]);
  var listHTML = '';
  var foldHTML = '';
  var elemGenericFolder = '';

  // For each type and folder
  for (var type in list) {
    if (scanType === 0 || (scanType === 1 && type === 'maps') || (scanType === 2 && type === 'portals')) {
      listHTML += '<h3>' + type + ':</h3>';

      for (var idFolders in list[type]) {
        var label = list[type][idFolders]['label'];

        // Create a folder
        foldHTML = `<div class="bookmarkFolder" id="${idFolders}" data-type="${type}" data-id="${idFolders}" onclick="${clickAction}(this);return false;">${label}</div>`;

        if (idFolders !== window.plugin.bookmarks.KEY_OTHER_BKMRK) {
          listHTML += foldHTML;
        } else {
          if (showOthersF === true) {
            elemGenericFolder = foldHTML;
          }
        }
      }
    }
    listHTML += elemGenericFolder;
    elemGenericFolder = '';
  }

  // Append all folders
  var r = `<div class="bookmarksDialog" id="${idBox}">${listHTML}</div>`;
  return r;
};

// the folders of both kinds of bookmarks, except the folder of the bookmarks outside any folder
window.plugin.bookmarks.folders = () =>
  ['maps', 'portals'].flatMap((type) =>
    Object.entries(window.plugin.bookmarks.currentProject?.[type] ?? {})
      .filter(([id]) => id !== window.plugin.bookmarks.KEY_OTHER_BKMRK)
      // labels are stored escaped for the bookmarks box, which shows them as HTML
      .map(([id, folder]) => ({ id: `${type}/${id}`, title: `${window.plugin.bookmarks.unescapeHtml(folder.label)} (${type})`, type, folderId: id }))
  );

/**
 * Asks for a new name of a folder in a dialog that shows the current one, and renames it
 *
 * @param {string} type - 'maps' or 'portals'
 * @param {string} idFold - Folder id
 * @returns {Promise<string|undefined>} What was done, undefined when no name was given
 */
window.plugin.bookmarks.renameFolder = async (type, idFold) => {
  const folder = window.plugin.bookmarks.currentProject[type][idFold];
  const name = await IITC.utils.promptText({ title: 'Rename folder', value: window.plugin.bookmarks.unescapeHtml(folder.label) });
  if (name === undefined) return undefined;

  folder.label = window.plugin.bookmarks.escapeHtml(name);
  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  IITC.hooks.fire('pluginBkmrksEdit', { target: 'all', action: 'import' });

  console.log('BOOKMARKS: renamed bookmarks folder');
  return 'Renamed';
};

// on a smartphone the box fills a pane of the app
const hasMovableBox = () => !window.isApp && !window.plugin.bookmarks.isSmart;

window.plugin.bookmarks.registerOptions = () => {
  IITC.options.register('bookmarks', {
    title: 'Bookmarks',
    shortcut: { label: 'Bookmarks Opt' },
    blocks: [
      {
        type: 'export',
        title: 'Export bookmarks',
        description: 'Bookmarks and folders, as text or a file',
        data: () => window.plugin.bookmarks.exportData(),
        filename: 'IITC-bookmarks.json',
        dataType: 'application/json',
      },
      {
        type: 'import',
        title: 'Import bookmarks',
        description: 'From text or a file; replaces all bookmarks',
        onData: (text) => window.plugin.bookmarks.importData(text),
        accept: 'application/json',
      },
      { type: 'heading', title: 'Folders' },
      {
        type: 'text',
        text: 'No folders yet. Add one with + Folder in the bookmarks',
        visible: () => !window.plugin.bookmarks.folders().length,
      },
      {
        type: 'repeat',
        over: () => window.plugin.bookmarks.folders(),
        blocks: [{ type: 'action', title: 'Rename', action: (folder) => window.plugin.bookmarks.renameFolder(folder.type, folder.folderId) }],
      },
      { type: 'heading', title: 'Bookmarks box', visible: hasMovableBox },
      {
        type: 'action',
        title: 'Box position',
        description: 'Keeps the box where it is now',
        button: 'Save',
        visible: hasMovableBox,
        action: () => window.plugin.bookmarks.optBox('save'),
      },
      {
        type: 'action',
        title: 'Default box position',
        description: 'Moves the box back to the top left corner',
        button: 'Reset',
        visible: hasMovableBox,
        action: () => window.plugin.bookmarks.optBox('reset'),
      },
      { type: 'heading', title: 'Danger zone' },
      {
        type: 'action',
        title: 'Delete all bookmarks',
        description: 'Bookmarks and folders; asks before deleting, cannot be undone',
        button: 'Delete',
        action: () => window.plugin.bookmarks.optReset(),
      },
    ],
  });
};

/** ************************************************************************************************************************************************************/
/** AUTO DRAW **************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.dialogDrawer = function () {
  window.dialog({
    html: window.plugin.bookmarks.dialogLoadList,
    dialogClass: 'ui-dialog-autodrawer',
    id: 'plugin-bookmarks-move-bookmark',
    title: 'Bookmarks - Auto Draw',
    buttons: {
      DRAW: function () {
        window.plugin.bookmarks.draw(0);
      },
      'DRAW&VIEW': function () {
        window.plugin.bookmarks.draw(1);
      },
    },
  });
  window.plugin.bookmarks.autoDrawOnSelect();
};

window.plugin.bookmarks.draw = function (view) {
  var latlngs = [];
  $('#bkmrksAutoDrawer a.bkmrk.selected').each(function (i) {
    var tt = $(this).data('latlng');
    latlngs[i] = tt;
  });

  if (latlngs.length >= 2 && latlngs.length <= 3) {
    // TODO: add an API to draw-tools rather than assuming things about its internals

    var layer, layerType;
    if (latlngs.length === 2) {
      layer = L.geodesicPolyline(latlngs, window.plugin.drawTools.lineOptions);
      layerType = 'polyline';
    } else {
      layer = L.geodesicPolygon(latlngs, window.plugin.drawTools.polygonOptions);
      layerType = 'polygon';
    }

    window.map.fire('draw:created', {
      layer: layer,
      layerType: layerType,
    });

    if ($('#bkmrkClearSelection').prop('checked')) $('#bkmrksAutoDrawer a.bkmrk.selected').removeClass('selected');

    if (window.plugin.bookmarks.isSmart) {
      IITC.panes.show('map');
    }

    // Shown the layer if it is hidden
    if (!window.map.hasLayer(window.plugin.drawTools.drawnItems)) {
      window.map.addLayer(window.plugin.drawTools.drawnItems);
    }

    if (view) {
      window.map.fitBounds(layer.getBounds());
    }
  }
};

window.plugin.bookmarks.autoDrawOnSelect = function () {
  var latlngs = [];
  $('#bkmrksAutoDrawer a.bkmrk.selected').each(function (i) {
    var tt = $(this).data('latlng');
    latlngs[i] = tt;
  });

  var text = 'You must select 2 or 3 portals!';
  var color = 'red';

  function distanceElement(distance) {
    var text = window.formatDistance(distance);
    return distance >= 200000 ? '<em data-popover="Long distance link" class="help longdistance">' + text + '</em>' : text;
  }

  if (latlngs.length === 2) {
    var distance = new L.LatLng(...latlngs[0]).distanceTo(latlngs[1]);
    text = 'Distance between portals: ' + distanceElement(distance);
    color = '';
  } else if (latlngs.length === 3) {
    var distances = latlngs.map(function (ll1, i, latlngs) {
      var ll2 = latlngs[(i + 1) % 3];
      return distanceElement(new L.LatLng(...ll1).distanceTo(ll2));
    });
    text = 'Distances: ' + distances.join(', ');
    color = '';
  }

  $('#bkmrksAutoDrawer p').html(text).css('color', color);
};

window.plugin.bookmarks.dialogLoadList = function () {
  var r = 'The "<a href="' + '@url_homepage@' + '" target="_BLANK"><strong>Draw Tools</strong></a>" plugin is required.</span>';

  if (!window.plugin.bookmarks || !window.plugin.drawTools) {
    $('.ui-dialog-autodrawer .ui-dialog-buttonset .ui-button:not(:first)').hide();
  } else {
    var portalsList = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STORAGE]);
    var element = '';
    var elementTemp = '';
    var elemGenericFolder = '';

    // For each folder
    var list = portalsList.portals;
    for (var idFolders in list) {
      var folders = list[idFolders];

      // Create a label and a anchor for the sortable
      var folderLabel = `<a class="folderLabel" onclick="$(this).siblings('div').toggle();return false;">${folders['label']}</a>`;

      // Create a folder
      elementTemp = `<div class="bookmarkFolder" id="${idFolders}">${folderLabel}<div>`;

      // For each bookmark
      var fold = folders['bkmrk'];
      for (var idBkmrk in fold) {
        var bkmrk = fold[idBkmrk];
        var label = bkmrk['label'];
        var latlng = bkmrk['latlng'];

        // Create the bookmark
        elementTemp += `<a class="bkmrk" id="${idBkmrk}" onclick="$(this).toggleClass('selected');return false" data-latlng="[${latlng}]">${label}</a>`;
      }
      elementTemp += '</div></div>';

      if (idFolders !== window.plugin.bookmarks.KEY_OTHER_BKMRK) {
        element += elementTemp;
      } else {
        elemGenericFolder += elementTemp;
      }
    }
    element += elemGenericFolder;

    // Append all folders and bookmarks
    r =
      '<div id="bkmrksAutoDrawer">' +
      '<label style="margin-bottom: 9px; display: block;">' +
      '<input style="vertical-align: middle;" type="checkbox" id="bkmrkClearSelection" checked>' +
      ' Clear selection after drawing</label>' +
      '<p style="margin-bottom:9px;color:red">You must select 2 or 3 portals!</p>' +
      '<div onclick="window.plugin.bookmarks.autoDrawOnSelect();return false;">' +
      element +
      '</div>' +
      '</div>';
  }
  return r;
};

/** ************************************************************************************************************************************************************/
/** SYNC *******************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
// Delay the syncing to group a few updates in a single request
window.plugin.bookmarks.delaySync = function () {
  if (!window.plugin.bookmarks.enableSync) return;
  clearTimeout(window.plugin.bookmarks.delaySync.timer);
  window.plugin.bookmarks.delaySync.timer = setTimeout(function () {
    window.plugin.bookmarks.delaySync.timer = null;
    window.plugin.bookmarks.syncNow();
  }, window.plugin.bookmarks.SYNC_DELAY);
};

// Store the updateQueue in updatingQueue and upload
window.plugin.bookmarks.syncNow = function () {
  if (!window.plugin.bookmarks.enableSync) return;
  $.extend(window.plugin.bookmarks.updatingQueue, window.plugin.bookmarks.updateQueue);
  window.plugin.bookmarks.updateQueue = {};
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATING_QUEUE);
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);

  window.plugin.sync.updateMap('bookmarks', window.plugin.bookmarks.SYNC_FIELD, Object.keys(window.plugin.bookmarks.updatingQueue));
};

// localStorage keys holding bookmarks: the default project plus any MPE projects
window.plugin.bookmarks.getAllProjectKeys = () => {
  const keys = [window.plugin.bookmarks.DEFAULT_KEY_STORAGE];
  keys.push(...(window.plugin.mpe?.obj?.projects?.bookmarks?.pj ?? []));
  return keys;
};

// the default project keeps the plain 'portals' and 'maps' keys, the only ones an older client reads
window.plugin.bookmarks.makeSyncKey = (storageKey, list) =>
  storageKey === window.plugin.bookmarks.DEFAULT_KEY_STORAGE ? list : storageKey + window.plugin.bookmarks.SYNC_KEY_DELIMITER + list;

window.plugin.bookmarks.parseSyncKey = (syncKey) => {
  const idx = syncKey.lastIndexOf(window.plugin.bookmarks.SYNC_KEY_DELIMITER);
  if (idx === -1) return { storageKey: window.plugin.bookmarks.DEFAULT_KEY_STORAGE, list: syncKey };
  return { storageKey: syncKey.slice(0, idx), list: syncKey.slice(idx + window.plugin.bookmarks.SYNC_KEY_DELIMITER.length) };
};

window.plugin.bookmarks.seedProject = (storageKey) => {
  let data = {};
  const raw = localStorage[storageKey];
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      console.warn(`bookmarks: failed to parse localStorage[${storageKey}] while seeding sync`);
    }
  }

  window.plugin.bookmarks.LIST_TYPES.forEach((list) => {
    window.plugin.bookmarks.bkmrksObj[window.plugin.bookmarks.makeSyncKey(storageKey, list)] = data[list] ?? window.plugin.bookmarks.emptyList();
  });
};

window.plugin.bookmarks.seedSyncMap = () => {
  window.plugin.bookmarks.bkmrksObj = {};
  window.plugin.bookmarks.getAllProjectKeys().forEach(window.plugin.bookmarks.seedProject);
};

// a queued key with nothing behind it tells sync to drop it
window.plugin.bookmarks.queueProject = (storageKey) => {
  window.plugin.bookmarks.LIST_TYPES.forEach((list) => {
    window.plugin.bookmarks.updateQueue[window.plugin.bookmarks.makeSyncKey(storageKey, list)] = true;
  });
};

window.plugin.bookmarks.reconcileAfterMpeChange = (data) => {
  if (data?.data?.namespace !== 'bookmarks') return;

  const valid = new Set(window.plugin.bookmarks.getAllProjectKeys());
  const gone = new Set();
  const dropped = Object.keys(window.plugin.bookmarks.bkmrksObj).filter((syncKey) => {
    const { storageKey, list } = window.plugin.bookmarks.parseSyncKey(syncKey);
    // a mark outlives the project it belongs to
    if (list === window.plugin.bookmarks.DELETED_MARK || valid.has(storageKey)) return false;
    gone.add(storageKey);
    return true;
  });
  dropped.forEach((syncKey) => {
    delete window.plugin.bookmarks.bkmrksObj[syncKey];
    window.plugin.bookmarks.updateQueue[syncKey] = true;
  });
  gone.forEach((deletedKey) => {
    const mark = window.plugin.bookmarks.makeSyncKey(deletedKey, window.plugin.bookmarks.DELETED_MARK);
    window.plugin.bookmarks.bkmrksObj[mark] = Date.now();
    window.plugin.bookmarks.updateQueue[mark] = true;
  });

  // a project created a moment ago has no entry yet
  const storageKey = window.plugin.bookmarks.KEY_STORAGE;
  const isNew = !(window.plugin.bookmarks.makeSyncKey(storageKey, 'portals') in window.plugin.bookmarks.bkmrksObj);
  if (isNew) {
    window.plugin.bookmarks.seedProject(storageKey);
    window.plugin.bookmarks.queueProject(storageKey);
    // the project is back, so its mark goes
    const mark = window.plugin.bookmarks.makeSyncKey(storageKey, window.plugin.bookmarks.DELETED_MARK);
    delete window.plugin.bookmarks.bkmrksObj[mark];
    window.plugin.bookmarks.updateQueue[mark] = true;
  }

  if (dropped.length === 0 && !isNew) return;
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);
  window.plugin.bookmarks.delaySync();
};

window.plugin.bookmarks.registerFieldForSyncing = () => {
  // sync may not be loaded yet, and fires this hook once it is
  if (!window.plugin.sync) {
    IITC.hooks.on('pluginSyncReady', window.plugin.bookmarks.registerFieldForSyncing);
    return;
  }
  window.plugin.bookmarks.seedSyncMap();
  IITC.hooks.on('mpe', window.plugin.bookmarks.reconcileAfterMpeChange);
  // MPE can register its projects after the seeding above, leaving them out of the map
  IITC.hooks.on('pluginMpeReady', window.plugin.bookmarks.seedSyncMap);
  window.plugin.sync.registerMapForSync(
    'bookmarks',
    window.plugin.bookmarks.SYNC_FIELD,
    window.plugin.bookmarks.syncCallback,
    window.plugin.bookmarks.syncInitialized
  );
};

// fullUpdated is set whenever the file was last written by another client, meaning sync has
// just replaced the map wholesale, so every project's localStorage is rebuilt from it
window.plugin.bookmarks.syncCallback = (pluginName, fieldName, e, fullUpdated) => {
  if (fieldName !== window.plugin.bookmarks.SYNC_FIELD || !fullUpdated) return;

  const byProject = {};
  const marked = new Map();
  Object.entries(window.plugin.bookmarks.bkmrksObj).forEach(([syncKey, folders]) => {
    const { storageKey, list } = window.plugin.bookmarks.parseSyncKey(syncKey);
    if (list === window.plugin.bookmarks.DELETED_MARK) {
      marked.set(storageKey, folders);
      return;
    }
    // a key some other client keeps in the same file
    if (!window.plugin.bookmarks.LIST_TYPES.includes(list)) return;
    (byProject[storageKey] ??= {})[list] = folders;
  });
  Object.entries(byProject).forEach(([storageKey, data]) => {
    window.plugin.bookmarks.LIST_TYPES.forEach((list) => (data[list] ??= window.plugin.bookmarks.emptyList()));
    localStorage[storageKey] = JSON.stringify(data);
  });

  let dropMark = false;
  marked.forEach((markedAt, storageKey) => {
    // the default project is never deleted, whatever the file says
    if (storageKey === window.plugin.bookmarks.DEFAULT_KEY_STORAGE) return;

    const recreated = storageKey in byProject;
    if (!recreated) delete localStorage[storageKey];

    // a mark is dropped once the project is back, or once it has outlived its purpose
    const age = Date.now() - (Number.isFinite(markedAt) ? markedAt : Date.now());
    if (recreated || age > window.plugin.bookmarks.DELETED_MARK_TTL) {
      const mark = window.plugin.bookmarks.makeSyncKey(storageKey, window.plugin.bookmarks.DELETED_MARK);
      delete window.plugin.bookmarks.bkmrksObj[mark];
      window.plugin.bookmarks.updateQueue[mark] = true;
      dropMark = true;
    }
  });

  // the project open right now may be one of those just deleted
  if (marked.has(window.plugin.bookmarks.KEY_STORAGE) && !(window.plugin.bookmarks.KEY_STORAGE in byProject)) {
    window.plugin.mpe?.action?.switchProject?.('bookmarks', window.plugin.bookmarks.DEFAULT_KEY_STORAGE);
  }

  // so MPE learns about projects that arrived or went away on another device
  window.plugin.mpe?.data?.scanStorageForOne?.('bookmarks');

  // an older client writes the file without these keys, so the local copy is kept and pushed back
  const missing = window.plugin.bookmarks.getAllProjectKeys().filter((storageKey) => !(storageKey in byProject));
  missing.forEach((storageKey) => {
    window.plugin.bookmarks.seedProject(storageKey);
    window.plugin.bookmarks.queueProject(storageKey);
  });
  if (missing.length > 0 || dropMark) {
    window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);
    window.plugin.bookmarks.delaySync();
  }

  window.plugin.bookmarks.refreshBkmrks();
  window.plugin.bookmarks.resetAllStars();
  IITC.hooks.fire('pluginBkmrksSyncEnd', { target: 'all', action: 'sync' });
  console.log('BOOKMARKS: rebuilt from remote sync');
};

// syncing of the field is initialized, upload all queued update
window.plugin.bookmarks.syncInitialized = (pluginName, fieldName) => {
  if (fieldName !== window.plugin.bookmarks.SYNC_FIELD) return;
  window.plugin.bookmarks.enableSync = true;
  if (Object.keys(window.plugin.bookmarks.updateQueue).length > 0) {
    window.plugin.bookmarks.delaySync();
  }
};

window.plugin.bookmarks.storeLocal = function (mapping) {
  if (typeof window.plugin.bookmarks[mapping.field] !== 'undefined' && window.plugin.bookmarks[mapping.field] !== null) {
    localStorage[mapping.key] = JSON.stringify(window.plugin.bookmarks[mapping.field]);
  } else {
    localStorage.removeItem(mapping.key);
  }
};

window.plugin.bookmarks.syncBkmrks = function () {
  const storageKey = window.plugin.bookmarks.KEY_STORAGE;
  window.plugin.bookmarks.seedProject(storageKey);
  window.plugin.bookmarks.queueProject(storageKey);
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);
  window.plugin.bookmarks.delaySync();
};

/** ************************************************************************************************************************************************************/
/** HIGHLIGHTER ************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.highlight = function (data) {
  var guid = data.portal.options.ent[0];
  if (window.plugin.bookmarks.findByGuid(guid)) {
    data.portal.setStyle({ fillColor: 'red' });
  }
};

window.plugin.bookmarks.highlightRefresh = function (data) {
  if (window._current_highlighter === 'Bookmarked Portals') {
    if (
      data.action === 'sync' ||
      data.target === 'portal' ||
      (data.target === 'folder' && data.action === 'remove') ||
      (data.target === 'all' && data.action === 'import') ||
      (data.target === 'all' && data.action === 'reset') ||
      (data.target === 'all' && data.action === 'MPEswitch')
    ) {
      IITC.portal.highlighter.change('Bookmarked Portals');
    }
  }
};

/** ************************************************************************************************************************************************************/
/** BOOKMARKED PORTALS LAYER ***********************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.addAllStars = function () {
  var list = window.plugin.bookmarks.currentProject.portals;

  for (var idFolders in list) {
    for (var idBkmrks in list[idFolders]['bkmrk']) {
      var latlng = list[idFolders]['bkmrk'][idBkmrks].latlng.split(',');
      var guid = list[idFolders]['bkmrk'][idBkmrks].guid;
      var lbl = list[idFolders]['bkmrk'][idBkmrks].label;
      window.plugin.bookmarks.addStar(guid, latlng, lbl);
    }
  }
};

window.plugin.bookmarks.resetAllStars = function () {
  for (const guid in window.plugin.bookmarks.starLayers) {
    var starInLayer = window.plugin.bookmarks.starLayers[guid];
    window.plugin.bookmarks.starLayerGroup.removeLayer(starInLayer);
    delete window.plugin.bookmarks.starLayers[guid];
  }
  window.plugin.bookmarks.addAllStars();
  console.log('resetAllStars done');
};

window.plugin.bookmarks.addStar = function (guid, latlng, lbl) {
  // a portal bookmarked several times (e.g. duplicates in an import) has a single star
  if (window.plugin.bookmarks.starLayers[guid]) return;
  var star = new L.Marker(latlng, {
    icon: new L.Icon({
      iconUrl: '@include_img:images/marker-star.png@',
      iconAnchor: [15, 40],
      iconSize: [30, 40],
      tooltipAnchor: IITC.map.tooltipAnchors.pinHead,
    }),
  });
  // a portal loaded without its details has no title
  if (lbl && !IITC.utils.isTouchDevice()) star.bindTooltip(IITC.utils.escapeHtml(lbl));
  window.registerMarkerForOMS(star);
  star.on('spiderfiedclick', function () {
    IITC.portal.display.renderDetails(guid);
  });

  window.plugin.bookmarks.starLayers[guid] = star;
  star.addTo(window.plugin.bookmarks.starLayerGroup);
};

window.plugin.bookmarks.editStar = function (data) {
  if (data.target === 'portal') {
    if (data.action === 'add') {
      var guid = data.guid;
      var latlng = window.portals[guid].getLatLng();
      var lbl = window.portals[guid].options.data.title;
      window.plugin.bookmarks.addStar(guid, latlng, lbl);
    } else if (data.action === 'remove') {
      // keep the star while the portal is still bookmarked elsewhere
      if (window.plugin.bookmarks.findByGuid(data.guid)) return;
      var starInLayer = window.plugin.bookmarks.starLayers[data.guid];
      if (starInLayer) window.plugin.bookmarks.starLayerGroup.removeLayer(starInLayer);
      delete window.plugin.bookmarks.starLayers[data.guid];
    }
  } else if ((data.target === 'all' && (data.action === 'import' || data.action === 'reset')) || (data.target === 'folder' && data.action === 'remove')) {
    window.plugin.bookmarks.resetAllStars();
  }
};

/** ************************************************************************************************************************************************************/

window.plugin.bookmarks.setupPortalsList = function () {
  function onBookmarkChanged(data) {
    console.log(data, data.target, data.guid);

    if (data.target === 'portal' && data.guid) {
      if (window.plugin.bookmarks.findByGuid(data.guid)) $('[data-list-bookmark="' + data.guid + '"]').addClass('favorite');
      else $('[data-list-bookmark="' + data.guid + '"]').removeClass('favorite');
    } else {
      $('[data-list-bookmark]').each(function (i, element) {
        var guid = element.getAttribute('data-list-bookmark');
        if (window.plugin.bookmarks.findByGuid(guid)) $(element).addClass('favorite');
        else $(element).removeClass('favorite');
      });
    }
  }

  IITC.hooks.on('pluginBkmrksEdit', onBookmarkChanged);
  IITC.hooks.on('pluginBkmrksSyncEnd', onBookmarkChanged);

  window.plugin.portalslist.fields.unshift({
    // insert at first column
    title: '',
    value: function (portal) {
      return portal.options.guid;
    }, // we store the guid, but implement a custom comparator so the list does sort properly without closing and reopening the dialog
    sort: function (guidA, guidB) {
      var infoA = window.plugin.bookmarks.findByGuid(guidA);
      var infoB = window.plugin.bookmarks.findByGuid(guidB);
      if (infoA && !infoB) return 1;
      if (infoB && !infoA) return -1;
      return 0;
    },
    format: function (cell, portal, guid) {
      $(cell).addClass('portal-list-bookmark').attr('data-list-bookmark', guid);

      // for some reason, jQuery removes event listeners when the list is sorted. Therefore we use DOM's addEventListener
      $('<iitc-icon filled>star</iitc-icon>')
        .appendTo(cell)[0]
        .addEventListener(
          'click',
          function () {
            if (window.plugin.bookmarks.findByGuid(guid)) {
              window.plugin.bookmarks.switchStarPortal(guid);
            } else {
              window.plugin.bookmarks.addPortalBookmarkByMarker(portal, true);
            }
          },
          false
        );

      if (window.plugin.bookmarks.findByGuid(guid)) cell.className += ' favorite';
    },
  });
};

window.plugin.bookmarks.setupContent = function () {
  window.plugin.bookmarks.htmlBkmrksBox =
    '<div id="bookmarksBox">' +
    ' <div id="topBar">' +
    '  <a id="bookmarksMin" class="btn" onclick="window.plugin.bookmarks.switchStatusBkmrksBox(0);return false;" data-popover="Minimize" aria-label="Minimize">-</a>' +
    '  <div class="handle">...</div>' +
    '  <a id="bookmarksDel" class="btn" onclick="window.plugin.bookmarks.deleteMode();return false;" data-popover="Show/Hide \'X\' button">Show/Hide "X" button</a>' +
    ' </div>' +
    ' <div id="bookmarksTypeBar">' +
    '  <h5 class="bkmrk_maps current" onclick="window.plugin.bookmarks.switchPageBkmrksBox(this, 0);return false">Maps</h5>' +
    '  <h5 class="bkmrk_portals" onclick="window.plugin.bookmarks.switchPageBkmrksBox(this, 1);return false">Portals</h5>' +
    '  <div style="clear:both !important;"></div>' +
    ' </div>' +
    ' <div id="bkmrk_maps" class="bookmarkList current">' +
    '  <div class="addForm">' +
    '   <input placeholder="Insert label" />' +
    '   <a class="newMap" onclick="window.plugin.bookmarks.addElement(this, \'map\');return false;">+ Map</a>' +
    '   <a class="newFolder" onclick="window.plugin.bookmarks.addElement(this, \'folder\');return false;">+ Folder</a>' +
    '  </div>' +
    ' </div>' +
    ' <div id="bkmrk_portals" class="bookmarkList">' +
    '  <div class="addForm">' +
    '   <input placeholder="Insert label" />' +
    '   <a class="newFolder" onclick="window.plugin.bookmarks.addElement(this, \'folder\');return false;">+ Folder</a>' +
    '  </div>' +
    ' </div>' +
    ' <div style="border-bottom-width:1px;"></div>' +
    '</div>';

  window.plugin.bookmarks.htmlDisabledMessage = '<div data-popover="Your browser do not support localStorage">Plugin Bookmarks disabled*.</div>';
  window.plugin.bookmarks.htmlStar =
    '<a class="bkmrksStar" accesskey="b" onclick="window.plugin.bookmarks.switchStarPortal();return false;" data-popover="Save this portal in your bookmarks [b]" aria-label="Save this portal in your bookmarks"><iitc-icon filled>star</iitc-icon></a>';
  window.plugin.bookmarks.htmlMoveBtn =
    '<a id="bookmarksMove" class="btn" onclick="window.plugin.bookmarks.moveMode();return false;">Show/Hide "Move" button</a>';
};

/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.initMPE = function () {
  // MPE may not be loaded yet, and fires this hook once it is
  if (!window.plugin.mpe) {
    IITC.hooks.on('pluginMpeReady', window.plugin.bookmarks.initMPE);
    return;
  }

  window.plugin.mpe.setMultiProjects({
    namespace: 'bookmarks',
    title: 'Bookmarks for Maps and Portals',
    icon: 'bookmark',
    fa: 'fa-bookmark',
    defaultKey: window.plugin.bookmarks.DEFAULT_KEY_STORAGE,
    func_setKey: function (newKey) {
      window.plugin.bookmarks.KEY_STORAGE = newKey;
    },
    func_post: function () {
      // Delete all Markers (stared portals)
      for (var guid in window.plugin.bookmarks.starLayers) {
        var starInLayer = window.plugin.bookmarks.starLayers[guid];
        window.plugin.bookmarks.starLayerGroup.removeLayer(starInLayer);
        delete window.plugin.bookmarks.starLayers[guid];
      }
      // Create Storage if not exist
      window.plugin.bookmarks.createStorage();
      // Load Storage
      window.plugin.bookmarks.loadStorage();
      // window.plugin.bookmarks.saveStorage();

      // Delete and Regenerate Bookmark Lists
      window.plugin.bookmarks.refreshBkmrks();

      // Add Markers (stared portals)
      window.plugin.bookmarks.addAllStars();

      // Refresh Highlighter
      window.plugin.bookmarks.highlightRefresh({ target: 'all', action: 'MPEswitch' });
    },
  });
};

/** ************************************************************************************************************************************************************/

var setup = function () {
  window.plugin.bookmarks.isSmart = IITC.utils.isSmartphone();
  window.plugin.bookmarks.registerOptions();

  // HOOKS:
  // - pluginBkmrksEdit:    fired when a bookmarks/folder is removed, added or sorted,
  //                        also when a folder is opened/closed.
  // - pluginBkmrksSyncEnd: fired when the sync is finished;

  // If the storage not exists or is a old version
  window.plugin.bookmarks.createStorage();
  window.plugin.bookmarks.upgradeToNewStorage();

  // Load data from localStorage
  window.plugin.bookmarks.loadStorage();
  window.plugin.bookmarks.loadStorageBox();
  window.plugin.bookmarks.setupContent();
  window.plugin.bookmarks.setupCSS();

  const box = $(window.plugin.bookmarks.htmlBkmrksBox);
  window.plugin.bookmarks.box = box[0];
  if (!window.plugin.bookmarks.isSmart) {
    box.appendTo(document.body);
    window.plugin.bookmarks.addBoxButton();
    box.draggable({ handle: '.handle', containment: 'window' });
    box.find('#bookmarksMin, ul li, ul li a, ul li a span, h5, .addForm a').disableSelection();
    box.css({ top: window.plugin.bookmarks.statusBox.pos.x, left: window.plugin.bookmarks.statusBox.pos.y });
    window.plugin.bookmarks.drawLists();
  } else if (window.useAppPanes()) {
    IITC.panes.add({
      id: 'plugin-bookmarks',
      label: 'Bookmarks',
      icon: 'bookmark',
      render: window.plugin.bookmarks.renderPane,
      // a drop after this would save a list that is out of date
      onHide: window.plugin.bookmarks.destroySortables,
    });
  }
  IITC.toolbox.addButton({
    label: 'Auto draw',
    title: 'Draw lines/triangles between bookmarked portals [q]',
    action: window.plugin.bookmarks.dialogDrawer,
    accesskey: 'q',
  });

  if (window.plugin.bookmarks.isSmart) {
    // box.find('#topBar').prepend(window.plugin.bookmarks.htmlCallSetBox+window.plugin.bookmarks.htmlCalldrawBox); // work in progress
    box.find('#topBar').append(window.plugin.bookmarks.htmlMoveBtn);
  }

  if (window.plugin.bookmarks.statusBox['show'] === 0) {
    window.plugin.bookmarks.switchStatusBkmrksBox(0);
  }
  if (window.plugin.bookmarks.statusBox['page'] === 1) {
    box.find('h5.bkmrk_portals').trigger('click');
  }

  IITC.hooks.on('portalSelected', window.plugin.bookmarks.onPortalSelected);
  IITC.hooks.on('portalDetailsUpdated', window.plugin.bookmarks.onPortalSelected);
  IITC.hooks.on('search', window.plugin.bookmarks.onSearch);

  // MPE has to know the projects before syncing seeds them
  window.plugin.bookmarks.initMPE();

  // Sync
  IITC.hooks.on('pluginBkmrksEdit', window.plugin.bookmarks.syncBkmrks);
  window.plugin.bookmarks.registerFieldForSyncing();

  // Highlighter - bookmarked portals
  IITC.hooks.on('pluginBkmrksEdit', window.plugin.bookmarks.highlightRefresh);
  IITC.hooks.on('pluginBkmrksSyncEnd', window.plugin.bookmarks.highlightRefresh);
  IITC.portal.highlighter.add('Bookmarked Portals', window.plugin.bookmarks.highlight);

  // Layer - Bookmarked portals
  window.plugin.bookmarks.starLayerGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.bookmarks.starLayerGroup, 'Bookmarked Portals', { default: false });
  window.plugin.bookmarks.addAllStars();
  IITC.hooks.on('pluginBkmrksEdit', window.plugin.bookmarks.editStar);
  IITC.hooks.on('pluginBkmrksSyncEnd', window.plugin.bookmarks.resetAllStars);

  if (window.plugin.portalslist) {
    window.plugin.bookmarks.setupPortalsList();
  }
};
// moved setupCSS to the end to improve readability of built script
window.plugin.bookmarks.setupCSS = function () {
  $('<style>').prop('type', 'text/css').html('@include_css:bookmarks.css@').appendTo('head');
};
