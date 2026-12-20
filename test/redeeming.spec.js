import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../core/code/utils.js');
await import('../core/code/options.js');
await import('../core/code/options_general.js');
await import('../core/code/redeeming.js');
await import('../core/code/_deprecated.js');

const { COLORS_LVL } = window;

// a key pressed as the browser reports it: keydown, keypress for keys that make a character, keyup
const pressKey = (element, key) => {
  const keyCode = key === 'Enter' ? 13 : key.toUpperCase().charCodeAt(0);
  const KeyboardEvent = document.defaultView.KeyboardEvent;
  const init = { key, keyCode, which: keyCode, bubbles: true, cancelable: true };
  element.dispatchEvent(new KeyboardEvent('keydown', init));
  if (key === 'Enter' || key.length === 1) {
    const charCode = key === 'Enter' ? 13 : key.charCodeAt(0);
    element.dispatchEvent(new KeyboardEvent('keypress', { ...init, keyCode: charCode, charCode, which: charCode }));
  }
  element.dispatchEvent(new KeyboardEvent('keyup', init));
};

// globals the specs replace and put back after each test: sinon stubs only functions that already exist
const replaced = [
  [window, ['dialog', 'setupPlayerStat', 'PLAYER']],
  [IITC, ['requests']],
  [$.fn, ['dialog']],
];

// a request of IITC.requests.post that keeps its callbacks, so a test answers it
const fakeRequest = () => {
  const request = {};
  request.then = (onSuccess, onFailure) => Object.assign(request, { onSuccess, onFailure });
  return request;
};

describe('passcode redeeming', () => {
  let found;
  let dialog;
  let input;
  let post;

  // the server answers the passcode typed in the field, which the agent has cleared by then
  const respond = (data) => {
    input.value = 'code1';
    pressKey(input, 'Enter');
    input.value = '';
    post.lastCall.returnValue.onSuccess(data);
  };

  before(() => {
    found = replaced.flatMap(([owner, names]) => names.map((name) => [owner, name, Object.hasOwn(owner, name), owner[name]]));
  });

  // a new field set up for each test, as plugins that move the field set it up again
  beforeEach(() => {
    localStorage.clear();
    dialog = window.dialog = sinon.stub().callsFake(() => $('<div>'));
    post = sinon.stub().callsFake(fakeRequest);
    IITC.requests = { post };
    document.body.insertAdjacentHTML('beforeend', '<input id="redeem" type="text">');
    input = document.getElementById('redeem');
    window.setupRedeem();
  });

  afterEach(() => {
    input.remove();
    sinon.restore();
    for (const [owner, name, own, value] of found) {
      if (own) owner[name] = value;
      else delete owner[name];
    }
    localStorage.clear();
  });

  it('keeps the legacy globals as aliases of IITC.redeem', () => {
    const aliases = {
      REDEEM_SHORT_NAMES: 'shortNames',
      REDEEM_STATUSES: 'statuses',
      formatPasscodeLong: 'formatLong',
      formatPasscodeShort: 'formatShort',
      setupRedeem: 'setup',
    };
    for (const [legacy, name] of Object.entries(aliases)) {
      expect(IITC.redeem[name], name).to.exist;
      expect(window[legacy], legacy).to.equal(IITC.redeem[name]);
    }
  });

  it('keeps handleRedeemResponse, which takes the passcode from the request', () => {
    window.handleRedeemResponse({ rewards: { xm: '1000' } }, 'success', { passcode: 'code2' });

    expect(dialog.calledOnce).to.be.true;
    expect(dialog.firstCall.args[0].title).to.equal('Passcode: code2');
    expect(dialog.firstCall.args[0].html).to.equal(window.formatPasscodeLong({ xm: '1000' }));
  });

  describe('formatPasscodeLong', () => {
    it('lists the other rewards, XM, AP and the items with their counts and levels', () => {
      const html = window.formatPasscodeLong({
        other: ['A <b> & "c"'],
        xm: '1000',
        ap: '500',
        inventory: [
          {
            name: 'Resonator',
            awards: [
              { level: 8, count: 2 },
              { level: '5', count: 1 },
            ],
          },
          { name: 'Portal Shield', awards: [{ level: 0, count: 3 }] },
          { name: '<b>Odd</b> & Item', awards: [{ count: 1 }] },
        ],
      });

      expect(html).to.equal(
        '<p><strong>Passcode confirmed. Acquired items:</strong></p><ul class="redeemReward">' +
          '<li>A &lt;b&gt; &amp; &quot;c&quot;</li>' +
          '<li>1000 XM</li>' +
          '<li>500 AP</li>' +
          `<li>2x <span class="itemlevel" style="color:${COLORS_LVL[8]}">L8</span> Resonator</li>` +
          `<li>1x <span class="itemlevel" style="color:${COLORS_LVL[5]}">L5</span> Resonator</li>` +
          '<li>3x Portal Shield</li>' +
          '<li>1x &lt;b&gt;Odd&lt;/b&gt; &amp; Item</li>' +
          '</ul>'
      );
    });

    it('leaves out XM and AP when there are none', () => {
      expect(window.formatPasscodeLong({ xm: '0', ap: '0' })).to.equal(
        '<p><strong>Passcode confirmed. Acquired items:</strong></p><ul class="redeemReward"></ul>'
      );
    });
  });

  describe('formatPasscodeShort', () => {
    it('gives the other rewards, XM, AP and the items in one line, with the short names and levels', () => {
      const html = window.formatPasscodeShort({
        other: ['A <b>'],
        xm: '1000',
        ap: '500',
        inventory: [
          {
            name: 'Resonator',
            awards: [
              { level: 8, count: 2 },
              { level: '5', count: 1 },
            ],
          },
          { name: 'Portal Shield', awards: [{ level: 0, count: 3 }] },
          { name: 'Mystery <Cube>', awards: [{ level: 3, count: 4 }] },
          { name: 'Mystery Item', awards: [{ count: 1 }] },
        ],
      });

      expect(html).to.equal(
        '<p class="redeemReward">' +
          [
            'A &lt;b&gt;',
            '1000 XM',
            '500 AP',
            `2&nbsp;<span class="itemlevel" style="color:${COLORS_LVL[8]}">R8</span>`,
            `<span class="itemlevel" style="color:${COLORS_LVL[5]}">R5</span>`,
            '3&nbsp;S',
            `4&nbsp;<span class="itemlevel" style="color:${COLORS_LVL[3]}">L3</span> Mystery &lt;Cube&gt;`,
            'Mystery Item',
          ].join(', ') +
          '</p>'
      );
    });

    it('abbreviates the items of a reward as the server sends it', () => {
      const html = window.formatPasscodeShort({
        ap: '0',
        xm: '1331',
        other: [],
        inventory: [
          { name: 'Power Cube', awards: [{ level: 3, count: 10 }] },
          { name: 'Hypercube', awards: [{ level: 0, count: 10 }] },
          { name: 'Link Amp', awards: [{ level: 0, count: 3 }] },
          { name: 'Multi-hack', awards: [{ level: 0, count: 3 }] },
          { name: 'Heat Sink', awards: [{ level: 0, count: 3 }] },
          { name: 'Resonator', awards: [{ level: 4, count: 3 }] },
          { name: 'Portal Shield', awards: [{ level: 0, count: 3 }] },
        ],
      });

      expect(html).to.equal(
        '<p class="redeemReward">' +
          [
            '1331 XM',
            `10&nbsp;<span class="itemlevel" style="color:${COLORS_LVL[3]}">C3</span>`,
            '10&nbsp;HC',
            '3&nbsp;LA',
            '3&nbsp;MH',
            '3&nbsp;HS',
            `3&nbsp;<span class="itemlevel" style="color:${COLORS_LVL[4]}">R4</span>`,
            '3&nbsp;S',
          ].join(', ') +
          '</p>'
      );
    });

    it('gives an empty line when there is nothing', () => {
      expect(window.formatPasscodeShort({ xm: '0', ap: '0' })).to.equal('<p class="redeemReward"></p>');
    });

    it('takes the short names a plugin adds to REDEEM_SHORT_NAMES or replaces it with', () => {
      const data = { inventory: [{ name: 'Mystery Item', awards: [{ count: 2 }] }] };
      const shortNames = window.REDEEM_SHORT_NAMES;
      try {
        window.REDEEM_SHORT_NAMES['mystery item'] = 'MI';
        expect(window.formatPasscodeShort(data)).to.equal('<p class="redeemReward">2&nbsp;MI</p>');

        window.REDEEM_SHORT_NAMES = { 'mystery item': 'MY' };
        expect(window.formatPasscodeShort(data)).to.equal('<p class="redeemReward">2&nbsp;MY</p>');
      } finally {
        window.REDEEM_SHORT_NAMES = shortNames;
        delete shortNames['mystery item'];
      }
    });

    it('builds the HTML with the templates a plugin puts in place', () => {
      const { shortTemplate, levelTemplate } = IITC.redeem;
      try {
        IITC.redeem.shortTemplate = '<div>{items}</div>';
        IITC.redeem.levelTemplate = '<b>{label}</b>';
        expect(window.formatPasscodeShort({ inventory: [{ name: 'Resonator', awards: [{ level: 8, count: 1 }] }] })).to.equal('<div><b>R8</b></div>');
      } finally {
        Object.assign(IITC.redeem, { shortTemplate, levelTemplate });
      }
    });
  });

  describe('response', () => {
    const rewards = { xm: '1000', inventory: [{ name: 'Resonator', awards: [{ level: 8, count: 2 }] }] };

    it('shows the error the server returned, whatever else came with it', () => {
      respond({ error: 'Invalid <passcode>.', rewards });

      expect(dialog.calledOnce).to.be.true;
      expect(dialog.firstCall.args[0]).to.deep.equal({ title: 'Error: code1', html: '<strong>Invalid &lt;passcode&gt;.</strong>' });
    });

    it('tells about a response without rewards', () => {
      respond({});

      expect(dialog.calledOnce).to.be.true;
      expect(dialog.firstCall.args[0]).to.deep.equal({ title: 'Error: code1', html: '<strong>An unexpected error occurred</strong>' });
    });

    it('shows the rewards in the format chosen in the options', () => {
      IITC.options.set('iitc.passcodeFormat', 'short');

      respond({ rewards });

      const options = dialog.firstCall.args[0];
      expect(options.html).to.equal(window.formatPasscodeShort(rewards));
      expect(Object.keys(options.buttons)).to.deep.equal(['LONG']);
    });

    it('switches the format with the button: closes the dialog, keeps the choice and shows the other format', () => {
      // the jQuery UI dialog widget, which the specs do not load
      const close = ($.fn.dialog = sinon.spy());
      respond({ rewards });
      const first = dialog.firstCall;

      first.args[0].buttons.SHORT.call(first.returnValue[0]);

      expect(close.calledOnceWith('close')).to.be.true;
      expect(close.firstCall.thisValue[0]).to.equal(first.returnValue[0]);
      expect(IITC.options.get('iitc.passcodeFormat')).to.equal('short');
      expect(dialog.calledTwice).to.be.true;
      expect(dialog.secondCall.args[0].title).to.equal('Passcode: code1');
      expect(dialog.secondCall.args[0].html).to.equal(window.formatPasscodeShort(rewards));
    });

    it('formats the rewards with the function a plugin puts in place', () => {
      const formatPasscodeLong = window.formatPasscodeLong;
      try {
        window.formatPasscodeLong = (data) => `custom ${data.xm}`;
        respond({ rewards });
      } finally {
        window.formatPasscodeLong = formatPasscodeLong;
      }

      expect(dialog.firstCall.args[0].html).to.equal('custom 1000');
    });

    it('updates the agent from the player data that comes with the rewards', () => {
      const playerData = { nickname: 'agent', level: 16, team: 'RESISTANCE' };
      window.setupPlayerStat = sinon.spy();

      respond({ rewards, playerData });

      expect(window.PLAYER).to.equal(playerData);
      expect(window.setupPlayerStat.calledOnce).to.be.true;
    });
  });

  describe('passcode field', () => {
    it('sends the passcode on Enter, without the characters that cannot be printed', () => {
      input.value = 'code\u200b1\t';
      pressKey(input, 'Enter');

      expect(post.calledOnce).to.be.true;
      expect(post.firstCall.args[0]).to.equal('redeemReward');
      expect(post.firstCall.args[1]).to.deep.equal({ passcode: 'code1' });
    });

    it('sends nothing on another key, on the Enter that confirms an IME composition or with no passcode', () => {
      input.value = 'code1';
      pressKey(input, 'a');
      // as Safari sends it, after compositionend
      input.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true }));
      input.value = '\u200b';
      pressKey(input, 'Enter');

      expect(post.called).to.be.false;
    });

    it('tells why the request failed', () => {
      const fail = (error) => {
        input.value = 'code1';
        pressKey(input, 'Enter');
        post.lastCall.returnValue.onFailure(error);
        return dialog.lastCall.args[0];
      };

      expect(fail({ status: 429 })).to.deep.equal({
        title: 'Request failed: code1',
        html: '<strong>The HTTP request failed.</strong> You have been rate-limited by the server. Wait a bit and try again. (HTTP 429)',
      });
      expect(fail({ status: 418 }).html).to.equal('<strong>The HTTP request failed.</strong> The server indicated an error. (HTTP 418)');
      expect(fail({ status: 0 }).html).to.equal('<strong>The HTTP request failed.</strong> No status code was returned.');
      // an error that is not a RequestError has no status
      expect(fail(new TypeError()).html).to.equal('<strong>The HTTP request failed.</strong> No status code was returned.');

      window.REDEEM_STATUSES[418] = 'Not a teapot.';
      try {
        expect(fail({ status: 418 }).html).to.equal('<strong>The HTTP request failed.</strong> Not a teapot. (HTTP 418)');
      } finally {
        delete window.REDEEM_STATUSES[418];
      }
    });
  });
});
