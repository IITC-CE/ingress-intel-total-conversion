import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../../core/code/utils.js');
await import('../../core/code/popover.js');
await import('../../core/code/compat/jquery_ui_tooltip.js');

const HOVER_DELAY = 300;

const pointer = (type) => new document.defaultView.MouseEvent(type, { bubbles: true, cancelable: true });
const enter = (element) => element.dispatchEvent(pointer('pointerover'));
const leave = (element) => element.dispatchEvent(pointer('pointerout'));

const popover = () => document.getElementById('iitc-popover');
const isShown = () => !!popover() && !popover().hidden;

const addElement = (html) => {
  document.body.insertAdjacentHTML('beforeend', html);
  return document.body.lastElementChild;
};

describe('jQuery UI tooltip on IITC.popover', () => {
  let clock;

  // the pointer rests on the element for as long as the popover takes to show
  const hover = (element) => {
    enter(element);
    clock.tick(HOVER_DELAY);
  };

  before(() => {
    globalThis.MutationObserver = document.defaultView.MutationObserver;
    IITC.popover.setup();
  });

  beforeEach(() => {
    // from 0, before the clocks of the popover spec: a popover closed here does not shorten the delay there, and the
    // tests here hold whether the delay is shortened or not
    clock = sinon.useFakeTimers();
  });

  afterEach(() => {
    IITC.popover.close();
    leave(document.body);
    clock.restore();
    document.body.innerHTML = '';
  });

  it('opens after the delay, as the widget did, and closes and opens again by the methods of the widget', () => {
    const element = addElement('<div title="Now">x</div>');
    $(element).tooltip('open');
    expect(isShown()).to.be.false;
    clock.tick(HOVER_DELAY);
    expect(isShown()).to.be.true;

    $(element).tooltip('close');
    expect(isShown()).to.be.false;

    $(element).tooltip('open');
    clock.tick(HOVER_DELAY);
    expect(isShown()).to.be.true;
  });

  it('opens with the title a plugin sets and removes around open, on every hover', () => {
    const nick = addElement('<span>nick</span>');
    for (const text of ['level 8', 'level 9']) {
      enter(nick);
      $(nick).attr('title', text).tooltip('open').attr('title', null);
      clock.tick(HOVER_DELAY);
      expect(popover().textContent).to.equal(text);
      leave(nick);
    }
  });

  it('takes content and tooltipClass, and ignores the options it has no use for', () => {
    const element = addElement('<div>x</div>');
    $(element).tooltip({ content: '<i>Hi</i>', tooltipClass: 'mine', position: { my: 'center bottom' }, show: 100 });
    hover(element);

    expect(popover().innerHTML).to.equal('<i>Hi</i>');
    expect(popover().classList.contains('mine')).to.be.true;
  });

  it('asks a content function for the HTML, which it returns or hands to its callback later', () => {
    const element = addElement('<div>x</div>');
    const later = addElement('<p>y</p>');
    let respond;
    $(element).tooltip({
      content: function () {
        return `<u>${this.localName}</u>`;
      },
    });
    $(later).tooltip({
      content: (callback) => {
        respond = callback;
      },
    });

    hover(element);
    expect(popover().innerHTML).to.equal('<u>div</u>');
    leave(element);

    hover(later);
    expect(isShown()).to.be.false;
    respond('<s>p</s>');
    clock.runMicrotasks();
    expect(popover().innerHTML).to.equal('<s>p</s>');
  });

  it('turns the popover off and on again', () => {
    const element = addElement('<div title="Hi">x</div>');
    $(element).tooltip({ disabled: true });
    hover(element);
    expect(isShown()).to.be.false;

    $(element).tooltip('enable');
    hover(element);
    expect(isShown()).to.be.true;
  });
});
