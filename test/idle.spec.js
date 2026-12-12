import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

await import('../core/code/_deprecated.js');
await import('../core/code/idle.js');

// jsdom serves document.hidden from a prototype getter, so shadow it with an own property
const setVisibility = (state) => {
  Object.defineProperty(document, 'hidden', { value: state === 'hidden', configurable: true });
  document.dispatchEvent(new document.defaultView.Event('visibilitychange'));
};

const moveMouse = (x, y) => {
  document.body.dispatchEvent(new document.defaultView.MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
};

describe('IITC.idle', () => {
  let clock;

  before(() => {
    IITC.idle.setup();
  });

  beforeEach(() => {
    clock = sinon.useFakeTimers({ toFake: ['performance'] });
    delete window._hooks.idleResume;
    IITC.idle.reset();
  });

  // idle.js replaces the isIdle mock for all spec files
  // make the user active again, so that the other spec files do not find the user idle
  afterEach(() => {
    clock.restore();
    delete document.hidden;
    delete window._hooks.idleResume;
    IITC.idle.reset();
  });

  describe('visibilitychange', () => {
    it('leaves idle mode once the page is visible again', () => {
      const resume = sinon.spy();
      IITC.hooks.on('idleResume', resume);
      IITC.idle.set();
      expect(IITC.idle.isIdle()).to.be.true;

      setVisibility('visible');

      expect(IITC.idle.isIdle()).to.be.false;
      expect(IITC.idle._timeLimit).to.equal(window.MAX_IDLE_TIME);
      expect(resume.calledOnce).to.be.true;
    });

    it('leaves idle mode the page entered while hidden once it is visible again', () => {
      const resume = sinon.spy();
      IITC.hooks.on('idleResume', resume);
      setVisibility('hidden');
      clock.tick(window.REFRESH * 1000);
      expect(IITC.idle.isIdle()).to.be.true;

      setVisibility('visible');
      expect(resume.calledOnce).to.be.true;

      clock.tick(window.REFRESH * 1000);
      expect(IITC.idle.isIdle()).to.be.false;
    });

    it('keeps the page idle while it is still hidden', () => {
      const resume = sinon.spy();
      IITC.hooks.on('idleResume', resume);
      IITC.idle.set();

      setVisibility('hidden');

      expect(IITC.idle.isIdle()).to.be.true;
      expect(resume.called).to.be.false;
    });

    it('does not run the resume functions when the page was never idle', () => {
      const resume = sinon.spy();
      IITC.hooks.on('idleResume', resume);

      setVisibility('visible');

      expect(resume.called).to.be.false;
    });
  });

  describe('idleResume hook', () => {
    // the resume functions of chat and artifacts call isIdle and stop again if it is true
    it('handlers find the user active after set', () => {
      let idleDuringResume;
      IITC.hooks.on('idleResume', () => {
        idleDuringResume = IITC.idle.isIdle();
      });
      IITC.idle.set();

      IITC.idle.reset();

      expect(idleDuringResume).to.be.false;
    });

    // a handler can call reset, for example when it moves the map
    it('runs once when a handler resets the idle timer', () => {
      const resume = sinon.spy(() => IITC.idle.reset());
      IITC.hooks.on('idleResume', resume);
      clock.tick(window.MAX_IDLE_TIME * 1000);
      expect(IITC.idle.isIdle()).to.be.true;

      IITC.idle.reset();

      expect(resume.calledOnce).to.be.true;
    });
  });

  describe('inactivity', () => {
    it('enters idle mode once the user has been inactive for MAX_IDLE_TIME', () => {
      clock.tick((window.MAX_IDLE_TIME - 10) * 1000);
      expect(IITC.idle.isIdle()).to.be.false;

      clock.tick(10 * 1000);
      expect(IITC.idle.isIdle()).to.be.true;
    });

    it('enters idle mode within REFRESH seconds while the page is hidden', () => {
      setVisibility('hidden');

      clock.tick((window.REFRESH - 10) * 1000);
      expect(IITC.idle.isIdle()).to.be.false;

      clock.tick(10 * 1000);
      expect(IITC.idle.isIdle()).to.be.true;
    });

    it('enters idle mode within REFRESH seconds after a reset while the page is hidden', () => {
      setVisibility('hidden');
      IITC.idle.reset();

      clock.tick(window.REFRESH * 1000);

      expect(IITC.idle.isIdle()).to.be.true;
    });
  });

  describe('user activity', () => {
    it('leaves idle mode on a mouse move of more than 3 pixels', () => {
      const resume = sinon.spy();
      moveMouse(100, 100);
      IITC.hooks.on('idleResume', resume);
      IITC.idle.set();

      moveMouse(104, 100);

      expect(IITC.idle.isIdle()).to.be.false;
      expect(resume.calledOnce).to.be.true;
    });

    it('ignores a mouse move of 3 pixels or less', () => {
      moveMouse(100, 100);
      IITC.idle.set();

      moveMouse(103, 100);

      expect(IITC.idle.isIdle()).to.be.true;
    });

    it('leaves idle mode on a key press', () => {
      const resume = sinon.spy();
      IITC.hooks.on('idleResume', resume);
      IITC.idle.set();

      document.body.dispatchEvent(new document.defaultView.KeyboardEvent('keypress', { bubbles: true }));

      expect(IITC.idle.isIdle()).to.be.false;
      expect(resume.calledOnce).to.be.true;
    });
  });

  describe('window globals', () => {
    it('are aliases of IITC.idle', () => {
      const aliases = {
        _idleTimeLimit: '_timeLimit',
        idleReset: 'reset',
        idleSet: 'set',
        setupIdle: 'setup',
        isIdle: 'isIdle',
      };
      for (const [oldName, newName] of Object.entries(aliases)) {
        expect(window[oldName], oldName).to.equal(IITC.idle[newName]);
      }
    });

    it('counts the seconds of inactivity in window.idleTime', () => {
      clock.tick(42 * 1000);
      expect(window.idleTime).to.equal(42);

      window.idleTime = window.MAX_IDLE_TIME;

      expect(window.idleTime).to.equal(window.MAX_IDLE_TIME);
      expect(IITC.idle.isIdle()).to.be.true;
    });

    // the Android app writes window.idleTime = 0 to reset the timer
    it('leaves idle mode with the resume functions when window.idleTime is reset', () => {
      const resume = sinon.spy();
      IITC.hooks.on('idleResume', resume);
      clock.tick(window.MAX_IDLE_TIME * 1000);
      expect(IITC.idle.isIdle()).to.be.true;

      window.idleTime = 0;

      expect(IITC.idle.isIdle()).to.be.false;
      expect(resume.calledOnce).to.be.true;
    });

    // a plugin resume function can return false, for example with a && b
    it('runs all functions from window.addResumeFunction when one returns false or throws an error', () => {
      const resume = sinon.spy();
      window.addResumeFunction(() => false);
      window.addResumeFunction(() => {
        throw new Error('resume failed');
      });
      window.addResumeFunction(resume);
      IITC.idle.set();

      IITC.idle.reset();

      expect(resume.calledOnce).to.be.true;
      expect(IITC.idle.isIdle()).to.be.false;
    });
  });
});
