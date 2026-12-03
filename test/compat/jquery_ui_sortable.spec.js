import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { readFileSync } from 'node:fs';

/* global log, Sortable */
/* eslint-disable no-unused-expressions */

// the bundled file itself, as the userscript gets it
const source = readFileSync(new URL('../../core/external/Sortable-1.15.7.min.js', import.meta.url), 'utf8');
const sortableModule = { exports: {} };
new Function('module', 'exports', source)(sortableModule, sortableModule.exports);
globalThis.Sortable = sortableModule.exports;

await import('../../core/code/compat/jquery_ui_sortable.js');

const domWindow = document.defaultView;
const ROW = 20;
const COLUMN = 200;
const WIDTH = 100;

// jsdom lays nothing out: lists stand in columns, their items in rows, and the floating helper is not in the flow
const lists = [];
const rows = (list) => [...list.children].filter((child) => !child.classList.contains('ui-sortable-helper'));
const rect = (left, top, height) => ({ left, top, width: WIDTH, height, right: left + WIDTH, bottom: top + height, x: left, y: top });

function layout(el) {
  const column = lists.indexOf(el);
  if (column >= 0) return rect(column * COLUMN, 0, Math.max(rows(el).length, 1) * ROW);
  const list = el.parentNode;
  if (lists.includes(list)) {
    const index = rows(list).indexOf(el);
    return rect(lists.indexOf(list) * COLUMN, Math.max(index, 0) * ROW, ROW);
  }
  return rect(0, 0, 0);
}

function elementFromPoint(x, y) {
  const list = lists[Math.floor(x / COLUMN)];
  if (!list || x % COLUMN >= WIDTH) return document.body;
  return rows(list)[Math.floor(y / ROW)] ?? list;
}

function makeList(html, tag = 'ul') {
  const list = document.createElement(tag);
  list.innerHTML = html;
  document.body.append(list);
  lists.push(list);
  return list;
}

const items = (list) => rows(list).map((item) => item.id);
const point = (list, row) => ({ clientX: lists.indexOf(list) * COLUMN + 10, clientY: row * ROW + 5 });

describe('jQuery UI sortable on SortableJS', () => {
  let clock;
  let originalRect;

  // the left button is held from the press to the release
  const mouse = (target, type, at) =>
    target.dispatchEvent(new domWindow.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, ...at }));
  const touch = (target, type, at) => {
    const event = new domWindow.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ ...at, target }] });
    target.dispatchEvent(event);
  };

  // presses the item and moves the pointer through the points to the last one, where it lets go
  function drag(item, path, { by = 'mouse', hold = 0, afterPress, beforeDrop } = {}) {
    const fire = by === 'mouse' ? mouse : touch;
    const [down, up, move] = by === 'mouse' ? ['mousedown', 'mouseup', 'mousemove'] : ['touchstart', 'touchend', 'touchmove'];
    const start = path[0];
    fire(item, down, start);
    afterPress?.();
    clock.tick(hold);
    // the move that starts the drag is not looked under: a pointer goes on moving where it stops
    for (const at of [...path.slice(1), path.at(-1)]) {
      fire(document, move, at);
      // SortableJS starts the drag on the next tick and looks under the pointer every 50 ms
      clock.tick(60);
    }
    beforeDrop?.();
    fire(document, up, path.at(-1));
    clock.tick(10);
  }

  before(() => {
    originalRect = domWindow.HTMLElement.prototype.getBoundingClientRect;
    domWindow.HTMLElement.prototype.getBoundingClientRect = function () {
      return layout(this);
    };
    document.elementFromPoint = elementFromPoint;
  });

  after(() => {
    domWindow.HTMLElement.prototype.getBoundingClientRect = originalRect;
    delete document.elementFromPoint;
  });

  beforeEach(() => {
    clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  afterEach(() => {
    clock.restore();
    for (const list of lists.splice(0)) list.remove();
  });

  it('moves the dragged item and tells start, update and stop, with the list as this', () => {
    const list = makeList('<li id="task_0">a</li><li id="task_1">b</li><li id="task_2">c</li>');
    const calls = [];
    const record = (name) =>
      function (event, ui) {
        calls.push({ name, self: this, type: event.type, item: ui.item[0].id });
      };
    $(list).sortable({ start: record('start'), change: record('change'), update: record('update'), stop: record('stop') });

    drag(list.children[0], [point(list, 0), point(list, 1), point(list, 2)]);

    expect(items(list)).to.deep.equal(['task_1', 'task_2', 'task_0']);
    expect(calls).to.deep.equal([
      { name: 'start', self: list, type: 'sortstart', item: 'task_0' },
      { name: 'change', self: list, type: 'sortchange', item: 'task_0' },
      { name: 'update', self: list, type: 'sortupdate', item: 'task_0' },
      { name: 'stop', self: list, type: 'sortstop', item: 'task_0' },
    ]);
  });

  it('keeps the click that ends a drag from the item, and lets later clicks through', () => {
    const list = makeList('<li id="a"><a href="#a">a</a></li><li id="b">b</li>');
    const link = list.querySelector('a');
    const other = document.createElement('button');
    document.body.append(other);
    const clicked = sinon.spy();
    link.addEventListener('click', clicked);
    const click = (target) => target.dispatchEvent(new domWindow.MouseEvent('click', { bubbles: true, cancelable: true }));
    const dragOnce = () => {
      // SortableJS takes no press on the item while it moves the item to its place
      clock.tick(200);
      drag(link, [point(list, 0), point(list, 1)]);
    };
    // a click of the plugin is not the one of the drop
    $(list).sortable({ stop: () => other.click() });

    // Firefox clicks the dropped item after the timers of the drop have run
    dragOnce();
    expect(items(list)).to.deep.equal(['b', 'a']);
    expect(click(link)).to.be.false;
    expect(clicked.called).to.be.false;
    expect(click(link)).to.be.true;
    expect(clicked.callCount).to.equal(1);

    // a click outside the item gets through and ends the wait
    dragOnce();
    expect(click(list)).to.be.true;
    click(link);
    expect(clicked.callCount).to.equal(2);

    // Chrome sends no click once the item has moved, so the next press or key starts a click of its own
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) {
      dragOnce();
      document.body.dispatchEvent(new domWindow.Event(type, { bubbles: true }));
      click(link);
    }
    expect(clicked.callCount).to.equal(6);
    other.remove();
  });

  it('tells no update when the item is dropped where it was', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li>');
    const update = sinon.spy();
    const stop = sinon.spy();
    $(list).sortable({ update, stop });

    drag(list.children[0], [point(list, 0), point(list, 1), point(list, 0)]);

    expect(items(list)).to.deep.equal(['a', 'b']);
    expect(update.called).to.be.false;
    expect(stop.calledOnce).to.be.true;
  });

  it('drags on a touch screen after a long press, and leaves a short one to scroll the list', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li><li id="c">c</li>');
    const start = sinon.spy();
    $(list).sortable({ start });
    const path = [point(list, 0), point(list, 1), point(list, 2)];

    drag(list.children[0], path, { by: 'touch' });
    expect(items(list)).to.deep.equal(['a', 'b', 'c']);
    expect(start.called).to.be.false;

    drag(list.children[0], path, { by: 'touch', hold: 250 });
    expect(items(list)).to.deep.equal(['b', 'c', 'a']);
    expect(start.calledOnce).to.be.true;
  });

  it('drags by the handle only, past the distance, and not from the cancel elements', () => {
    const handled = makeList('<li id="a"><b>≡</b>a</li><li id="b"><b>≡</b>b</li><li id="c"><b>≡</b>c</li>');
    const far = makeList('<li id="d">d</li><li id="e">e</li><li id="f">f</li>');
    const cancelled = makeList('<li id="g">g <input></li><li id="h">h <input></li><li id="i">i <input></li>');
    const start = sinon.spy();
    $(handled).sortable({ handle: 'b' });
    $(far).sortable({ distance: 30, start });
    $(cancelled).sortable();
    const path = (list) => [point(list, 0), point(list, 1), point(list, 2)];

    drag(handled.children[0], path(handled));
    expect(items(handled)).to.deep.equal(['a', 'b', 'c']);
    drag(handled.children[0].querySelector('b'), path(handled));
    expect(items(handled)).to.deep.equal(['b', 'c', 'a']);

    drag(far.children[0], [point(far, 0), point(far, 1)]);
    expect(start.called).to.be.false;
    drag(far.children[0], path(far));
    expect(items(far)).to.deep.equal(['e', 'f', 'd']);

    drag(cancelled.children[0].querySelector('input'), path(cancelled));
    expect(items(cancelled)).to.deep.equal(['g', 'h', 'i']);
    drag(cancelled.children[0], path(cancelled));
    expect(items(cancelled)).to.deep.equal(['h', 'i', 'g']);
  });

  it('drags the items that match items, among other children', () => {
    const tbody = makeList('<tr id="anchor"><td></td></tr><tr id="r1" class="row"><td></td></tr><tr id="r2" class="row"><td></td></tr>', 'tbody');
    $(tbody).sortable({ items: '> tr.row' });

    drag(tbody.children[0], [point(tbody, 0), point(tbody, 1), point(tbody, 2)]);
    expect(items(tbody)).to.deep.equal(['anchor', 'r1', 'r2']);

    drag(tbody.children[1], [point(tbody, 1), point(tbody, 2)]);
    expect(items(tbody)).to.deep.equal(['anchor', 'r2', 'r1']);
  });

  it('hands an item over to the lists of connectWith only, with the events of jQuery UI in their order', () => {
    const calls = [];
    const record = (list, name) => (event, ui) => calls.push(`${list} ${name} ${ui.item[0].id} ${ui.sender?.[0].id ?? '-'}`);
    const callbacks = (list) =>
      Object.fromEntries(['activate', 'change', 'beforeStop', 'update', 'remove', 'receive', 'deactivate', 'stop'].map((name) => [name, record(list, name)]));
    const folder = (id, html, options) => {
      const list = makeList(html);
      list.id = id;
      if (options.connectWith) list.className = 'folder';
      // jsdom has no layout to guess the direction of a list of one item from
      $(list).sortable({ axis: 'y', ...options, ...callbacks(id) });
      return list;
    };
    const from = folder('from', '<li id="a">a</li><li id="b">b</li>', { connectWith: '.folder' });
    const to = folder('to', '<li id="c">c</li>', { connectWith: '.folder' });
    const other = folder('other', '<li id="d">d</li>', {});
    folder('next', '<li id="e">e</li>', { connectWith: '.folder' });
    folder('off', '<li id="f">f</li>', { connectWith: '.folder', disabled: true });

    drag(from.children[0], [point(from, 0), point(other, 0), point(other, 1)]);
    expect([items(from), items(other)]).to.deep.equal([['a', 'b'], ['d']]);

    calls.length = 0;
    drag(from.children[0], [point(from, 0), point(to, 1), point(to, 1), point(to, 0)]);
    expect([items(from), items(to)]).to.deep.equal([['b'], ['a', 'c']]);
    expect(calls).to.deep.equal([
      'to activate a from',
      'next activate a from',
      'from activate a from',
      'from change a -',
      'to change a from',
      'from change a -',
      'from beforeStop a -',
      'from update a -',
      'from remove a -',
      'to receive a from',
      'to update a from',
      'to deactivate a from',
      'next deactivate a from',
      'from deactivate a from',
      'from stop a -',
    ]);

    // the list the item comes back into is told as well
    calls.length = 0;
    drag(from.children[0], [point(from, 0), point(to, 0), point(to, 0), point(from, 0)]);
    expect(calls.filter((call) => call.includes('change'))).to.deep.equal(['from change b -', 'to change b from', 'from change b -', 'from change b from']);
  });

  it('gives a placeholder that is not on the page, and makes the dragged item an empty place with its classes', () => {
    const list = makeList(
      '<tr id="a"><td><b>a<i style="visibility: visible">i</i></b></td><td style="color: red">x</td></tr><tr id="b"><td>b</td></tr>',
      'tbody'
    );
    const row = list.querySelector('#a');
    const shown = () => [
      row.style.color,
      row.cells[0].style.visibility,
      row.querySelector('b').style.visibility,
      row.querySelector('i').style.visibility,
      row.cells[1].style.color,
    ];
    let during;
    $(list).sortable({
      placeholder: 'gap wide',
      // fanfields fills the placeholder in, as it would an empty row of jQuery UI
      start: (event, ui) => {
        ui.placeholder.html('<td colspan="2">&nbsp;</td>');
        during = {
          onPage: ui.placeholder[0].isConnected,
          placeholder: ui.placeholder[0],
          item: ui.item[0].className,
          helper: ui.helper[0],
          // the cells stay, what they show does not, even with a colour or a visibility of its own
          shown: shown(),
        };
        // and a plugin puts it on the page
        ui.placeholder.appendTo(document.body);
      },
      // as in jQuery UI, the helper is gone after beforeStop
      stop: (event, ui) => (during.helperOnStop = ui.helper),
    });

    drag(list.children[0], [point(list, 0), point(list, 1)]);

    expect(during.onPage).to.be.false;
    expect(during.placeholder.isConnected).to.be.false;
    expect(during.placeholder.className).to.equal('gap wide ui-sortable-placeholder');
    expect(during.item.split(' ')).to.include.members(['gap', 'wide']);
    expect(during.helper.classList.contains('ui-sortable-helper')).to.be.true;
    expect(during.helper.hasAttribute('id')).to.be.false;
    expect(during.helperOnStop).to.be.null;
    expect(during.shown).to.deep.equal(['transparent', '', 'hidden', 'hidden', 'transparent']);
    expect(row.className).to.equal('ui-sortable-handle');
    expect(shown()).to.deep.equal(['', '', '', 'visible', 'red']);
  });

  it('keeps the helper to the axis, on the background of the list, with the opacity of the options', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li>');
    list.style.backgroundColor = 'rgb(1, 2, 3)';
    $(list).sortable({ axis: 'y', opacity: 0.5 });
    // a plugin gives the helper a background of its own
    const tabs = makeList('<li id="c">c</li><li id="d">d</li>');
    tabs.className = 'tabs';
    tabs.style.backgroundColor = 'rgb(7, 8, 9)';
    const style = document.createElement('style');
    style.textContent = '.tabs .ui-sortable-helper { background-color: rgb(4, 5, 6); }';
    document.head.append(style);
    $(tabs).sortable({ axis: 'x' });
    const helperOf = (target) => {
      let helper;
      // the mouse goes across the axis as well
      const end = { ...point(target, 1), clientX: point(target, 1).clientX + 30 };
      drag(target.children[0], [point(target, 0), end], {
        beforeDrop: () => {
          const { transform, backgroundColor, opacity } = Sortable.ghost.style;
          helper = { transform, backgroundColor, opacity };
        },
      });
      return helper;
    };

    try {
      const helper = helperOf(list);
      expect(helper).to.deep.include({ backgroundColor: 'rgb(1, 2, 3)', opacity: '0.5' });
      expect(helper.transform).to.match(/^matrix\(1,\s*0,\s*0,\s*1,\s*0,\s*[1-9]/);
      const tab = helperOf(tabs);
      expect(tab).to.deep.include({ backgroundColor: '', opacity: '' });
      expect(tab.transform).to.match(/^matrix\(1,\s*0,\s*0,\s*1,\s*[1-9]\d*,\s*0\)/);
    } finally {
      style.remove();
    }
  });

  it('hides the dragged item without a placeholder class, and shows it again', () => {
    const list = makeList('<li id="a" style="visibility: visible">a</li><li id="b">b</li>');
    let visibility;
    $(list).sortable({ start: (event, ui) => (visibility = ui.item[0].style.visibility) });

    drag(list.children[0], [point(list, 0), point(list, 1)]);

    expect(visibility).to.equal('hidden');
    expect(list.querySelector('#a').style.visibility).to.equal('visible');
  });

  it('lists the ids of the items in their order, without the helper, while dragging too', () => {
    const list = makeList('<li id="task_0">a</li><li id="task_1" data-key="k1">b</li>');
    let during;
    $(list).sortable({ start: () => (during = $(list).sortable('toArray')) });

    expect($(list).sortable('toArray')).to.deep.equal(['task_0', 'task_1']);
    expect($(list).sortable('toArray', { attribute: 'data-key' })).to.deep.equal(['', 'k1']);

    drag(list.children[0], [point(list, 0), point(list, 1)]);
    expect(during).to.deep.equal(['task_0', 'task_1']);
  });

  it('reads and changes options, and stops dragging while disabled', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li>');
    $(list).sortable({ axis: 'y' });

    expect($(list).sortable('option', 'axis')).to.equal('y');
    expect($(list).sortable('option')).to.include({ axis: 'y', items: '> *', disabled: false });
    expect($(list).sortable('option', 'helper')).to.equal('original');
    expect($(list).sortable('option', 'update')).to.be.null;

    $(list).sortable('disable');
    drag(list.children[0], [point(list, 0), point(list, 1)]);
    expect(items(list)).to.deep.equal(['a', 'b']);

    $(list).sortable({ disabled: false });
    drag(list.children[0], [point(list, 0), point(list, 1)]);
    expect(items(list)).to.deep.equal(['b', 'a']);

    // SortableJS guesses the direction again
    $(list).sortable('option', 'axis', false);
    expect(Sortable.get(list).option('direction')).to.be.a('function');
  });

  it('sorts on when options change during the drag', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li><li id="c">c</li>');
    $(list).sortable({ start: () => $(list).sortable('option', 'opacity', 0.5) });

    drag(list.children[0], [point(list, 0), point(list, 1), point(list, 2)]);

    expect(items(list)).to.deep.equal(['b', 'c', 'a']);
  });

  it('ends the drag on a move with no button held, as when the button is let go outside the window', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li>');
    const stop = sinon.spy();
    $(list).sortable({ stop });

    const item = list.children[0];
    mouse(item, 'mousedown', point(list, 0));
    for (const at of [point(list, 1), point(list, 1)]) {
      mouse(document, 'mousemove', at);
      clock.tick(60);
    }
    expect(document.querySelector('.ui-sortable-helper')).to.exist;
    document.dispatchEvent(new domWindow.MouseEvent('mousemove', { bubbles: true, buttons: 0, ...point(list, 1) }));
    // as after the release in drag(), the timers SortableJS set in the drag run out
    clock.tick(10);

    expect(stop.calledOnce).to.be.true;
    expect(items(list)).to.deep.equal(['b', 'a']);
    expect(item.className).to.equal('ui-sortable-handle');
    expect(document.querySelector('.ui-sortable-helper')).to.be.null;
  });

  it('keeps the instance where plugins look for it, and marks the handles again on refresh', () => {
    const list = makeList('<li><b>≡</b></li>');
    $(list).sortable({ handle: 'b' });
    const instance = $(list).data('ui-sortable');

    expect(instance).to.exist;
    expect($(list).sortable('instance')).to.equal(instance);
    // plugins ask it whether a list is sortable
    expect($('<ul>').sortable('instance')).to.be.undefined;
    expect($().sortable('instance')).to.be.undefined;
    expect($(list).sortable('widget')[0]).to.equal(list);
    expect(list.className).to.equal('ui-sortable');

    $(list).append('<li><b>≡</b></li>');
    $(list).sortable('refresh');
    expect(list.querySelectorAll('b.ui-sortable-handle')).to.have.length(2);
    expect(list.querySelectorAll('li.ui-sortable-handle')).to.have.length(0);
  });

  it('stops sorting on destroy, as when the list is removed with jQuery', async () => {
    const list = makeList('<li id="a">a<ul><li id="inner"></li></ul></li><li id="b">b</li>');
    const removed = makeList('<li>c</li>');
    $(list).add(removed).sortable();
    $(list).find('ul').sortable();

    $(list).sortable('destroy');
    expect(list.className).to.equal('');
    expect($(list).data('ui-sortable')).to.be.undefined;
    expect(Sortable.get(list)).to.not.exist;
    expect(list.querySelector('#a').className).to.equal('');
    expect(list.querySelector('#inner').className).to.equal('ui-sortable-handle');
    drag(list.children[0], [point(list, 0), point(list, 1)]);
    expect(items(list)).to.deep.equal(['a', 'b']);

    const sortable = Sortable.get(removed);
    // a copy made with its handlers is not the list
    $(removed).clone(true).appendTo(document.body).remove();
    await Promise.resolve();
    expect(sortable.el).to.equal(removed);
    $(removed).remove();
    await Promise.resolve();
    expect(sortable.el).to.be.null;
  });

  it('gives the dragged item back when the list is destroyed while it is pressed or dragged', () => {
    const list = makeList('<li id="a"><b>a</b></li><li id="b">b</li>');
    const item = list.querySelector('#a');
    $(list).sortable({ placeholder: 'gap' });

    drag(item, [point(list, 0)], { afterPress: () => $(list).sortable('destroy') });
    expect(item.className).to.equal('');
    expect(item.style.willChange).to.equal('');

    $(list).sortable({ placeholder: 'gap' });
    drag(item, [point(list, 0), point(list, 1)], { beforeDrop: () => $(list).sortable('destroy') });
    expect(item.className).to.equal('');
    expect(item.style.willChange).to.equal('');
    expect(item.querySelector('b').style.visibility).to.equal('');
    expect(document.querySelector('.ui-sortable-helper')).to.be.null;
  });

  it('lets the drag go on when another list is destroyed, before the item moves and after', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li><li id="c">c</li>');
    const others = [makeList('<li>d</li>'), makeList('<li>e</li>')];
    $(list).add(others).sortable();

    drag(list.children[0], [point(list, 0), point(list, 1), point(list, 2)], {
      afterPress: () => $(others[0]).sortable('destroy'),
      beforeDrop: () => $(others[1]).sortable('destroy'),
    });

    expect(items(list)).to.deep.equal(['b', 'c', 'a']);
    expect(list.querySelector('#a').className).to.equal('ui-sortable-handle');
    expect(others.map((other) => Sortable.get(other))).to.deep.equal([null, null]);
  });

  it('ends the drag when the list the item is in is destroyed, and when the pressed item is taken out', () => {
    const from = makeList('<li id="a">a</li><li id="b">b</li>');
    const to = makeList('<li id="c">c</li>');
    from.className = to.className = 'folder';
    // jsdom has no layout to guess the direction of a list of one item from
    $(from).add(to).sortable({ axis: 'y', connectWith: '.folder', placeholder: 'gap' });

    const item = document.getElementById('a');
    mouse(item, 'mousedown', point(from, 0));
    for (const at of [point(to, 0), point(to, 1), point(to, 1)]) {
      mouse(document, 'mousemove', at);
      clock.tick(60);
    }
    $(to).sortable('destroy');
    // the pointer goes on, back over the list the item came from
    for (const at of [point(from, 1), point(from, 1)]) {
      mouse(document, 'mousemove', at);
      clock.tick(60);
    }
    mouse(document, 'mouseup', point(from, 1));
    expect(item.className).to.equal('ui-sortable-handle');
    expect(document.querySelector('.ui-sortable-helper')).to.be.null;

    // a plugin draws the list anew while an item is pressed, and destroys the sorting
    clock.tick(200);
    drag(from.children[0], [point(from, 0)], {
      afterPress: () => {
        from.children[0].remove();
        $(from).sortable('destroy');
      },
    });
    expect(Sortable.get(from)).to.not.exist;
    expect(from.classList.contains('ui-sortable')).to.be.false;
  });

  it('keeps every list sortable when a callback throws or the placeholder is not a class name', () => {
    const broken = makeList('<li id="a">a</li><li id="b">b</li>');
    const list = makeList('<li id="c">c</li><li id="d">d</li>');
    const error = new Error('plugin');
    const logged = sinon.stub(log, 'error');
    $(broken).sortable({
      placeholder: { element: () => document.createElement('li'), update: () => {} },
      update: () => {
        throw error;
      },
    });
    $(list).sortable();

    try {
      drag(broken.children[0], [point(broken, 0), point(broken, 1)]);
      drag(list.children[0], [point(list, 0), point(list, 1)]);
    } finally {
      logged.restore();
    }

    expect(items(broken)).to.deep.equal(['b', 'a']);
    expect(broken.querySelector('#a').style.visibility).to.equal('');
    expect(logged.calledOnceWith(error)).to.be.true;
    expect(items(list)).to.deep.equal(['d', 'c']);
  });

  it('triggers the events on the list as jQuery events, which bubble, and the methods work from create on', () => {
    const list = makeList('<li id="a">a</li><li id="b">b</li>');
    let created;
    const updated = sinon.spy();
    $(document.body).on('sortupdate', updated);
    $(list).sortable({
      create: function () {
        created = $(this).sortable('toArray');
      },
    });

    drag(list.children[0], [point(list, 0), point(list, 1)]);
    $(document.body).off('sortupdate', updated);

    expect(created).to.deep.equal(['a', 'b']);
    expect(updated.calledOnce).to.be.true;
    expect(updated.firstCall.args[1].item[0].id).to.equal('a');
  });
});
