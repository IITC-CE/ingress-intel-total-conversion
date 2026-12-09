import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, log */
/* eslint-disable no-unused-expressions */

await import('../core/code/hooks.js');

// other specs replace window.runHooks with spies and leave them behind, so the real hook
// functions are kept from the import and put back for the duration of these tests
const realHooks = { runHooks: window.runHooks, addHook: window.addHook, removeHook: window.removeHook };
let replacedHooks;

// every test takes its own event names, so handlers of other specs never run here
let eventCount = 0;
let events = [];
const newEvent = () => {
  const event = `test-hook-${++eventCount}`;
  events.push(event);
  return event;
};

describe('hooks', () => {
  before(() => {
    replacedHooks = { runHooks: window.runHooks, addHook: window.addHook, removeHook: window.removeHook };
    Object.assign(window, realHooks);
  });

  after(() => {
    Object.assign(window, replacedHooks);
  });

  beforeEach(() => {
    sinon.stub(log, 'warn');
    sinon.stub(log, 'error');
  });

  afterEach(() => {
    sinon.restore();
    events.forEach((event) => delete window._hooks[event]);
    events = [];
  });

  describe('runHooks', () => {
    it('returns true when the event has no handlers', () => {
      expect(window.runHooks(newEvent(), {})).to.be.true;
    });

    it('calls the handlers in the order they were added, with the data', () => {
      const event = newEvent();
      const data = { value: 1 };
      const first = sinon.spy();
      const second = sinon.spy();
      window.addHook(event, first);
      window.addHook(event, second);

      expect(window.runHooks(event, data)).to.be.true;

      expect(first.calledOnceWithExactly(data)).to.be.true;
      expect(second.calledOnceWithExactly(data)).to.be.true;
      expect(first.calledBefore(second)).to.be.true;
    });

    it('passes the same data object, so a change made by one handler reaches the next and the caller', () => {
      const event = newEvent();
      const data = {};
      window.addHook(event, (d) => {
        d.first = true;
      });
      window.addHook(event, (d) => {
        d.sawFirst = d.first;
      });

      window.runHooks(event, data);

      expect(data).to.deep.equal({ first: true, sawFirst: true });
    });

    it('stops at a handler that returns false and returns false', () => {
      const event = newEvent();
      const after = sinon.spy();
      window.addHook(event, () => false);
      window.addHook(event, after);

      expect(window.runHooks(event, {})).to.be.false;
      expect(after.called).to.be.false;
    });

    it('goes on when a handler returns a falsy value other than false', () => {
      const event = newEvent();
      const after = sinon.spy();
      window.addHook(event, () => 0);
      window.addHook(event, () => null);
      window.addHook(event, () => undefined);
      window.addHook(event, after);

      expect(window.runHooks(event, {})).to.be.true;
      expect(after.calledOnce).to.be.true;
    });

    it('logs an error thrown by a handler and runs the rest', () => {
      const event = newEvent();
      const after = sinon.spy();
      window.addHook(event, () => {
        throw new Error('broken handler');
      });
      window.addHook(event, after);

      expect(window.runHooks(event, {})).to.be.true;
      expect(after.calledOnce).to.be.true;
      expect(log.error.calledOnce).to.be.true;
      expect(log.error.firstCall.args[0]).to.include(event);
    });

    it('calls a handler added twice two times', () => {
      const event = newEvent();
      const handler = sinon.spy();
      window.addHook(event, handler);
      window.addHook(event, handler);

      window.runHooks(event, {});

      expect(handler.calledTwice).to.be.true;
    });

    it('runs a nested call of the same event in full, and its false result does not stop the outer one', () => {
      const event = newEvent();
      const calls = [];
      let innerResult;
      window.addHook(event, (depth) => {
        calls.push(`a${depth}`);
        if (depth === 0) innerResult = window.runHooks(event, 1);
      });
      window.addHook(event, (depth) => {
        calls.push(`b${depth}`);
        return depth === 0;
      });

      expect(window.runHooks(event, 0)).to.be.true;

      expect(innerResult).to.be.false;
      expect(calls).to.deep.equal(['a0', 'a1', 'b1', 'b0']);
    });
  });

  describe('addHook', () => {
    it('keeps the handlers themselves in window._hooks, as external plugins read them from there', () => {
      const event = newEvent();
      const first = () => {};
      const second = () => {};
      window.addHook(event, first);
      window.addHook(event, second);

      expect(window._hooks[event]).to.deep.equal([first, second]);
    });
  });

  describe('removeHook', () => {
    it('removes only the given handler', () => {
      const event = newEvent();
      const kept = sinon.spy();
      const removed = sinon.spy();
      window.addHook(event, kept);
      window.addHook(event, removed);

      window.removeHook(event, removed);
      window.runHooks(event, {});

      expect(kept.calledOnce).to.be.true;
      expect(removed.called).to.be.false;
    });

    it('removes one registration of a handler added twice', () => {
      const event = newEvent();
      const handler = sinon.spy();
      window.addHook(event, handler);
      window.addHook(event, handler);

      window.removeHook(event, handler);
      window.runHooks(event, {});

      expect(handler.calledOnce).to.be.true;
    });

    it('warns when the handler was not added for the event', () => {
      const event = newEvent();
      window.addHook(event, () => {});

      window.removeHook(event, () => {});

      expect(log.warn.calledOnce).to.be.true;
      expect(window._hooks[event]).to.have.length(1);
    });

    it('does nothing for an event without handlers', () => {
      expect(() => window.removeHook(newEvent(), () => {})).to.not.throw();
    });
  });

  describe('changes while the hooks run', () => {
    it('does not call a handler removed by an earlier one in the same run', () => {
      const event = newEvent();
      const removed = sinon.spy();
      window.addHook(event, () => window.removeHook(event, removed));
      window.addHook(event, removed);

      window.runHooks(event, {});

      expect(removed.called).to.be.false;
    });

    it('still calls the next handlers when one removes itself', () => {
      const event = newEvent();
      const after = sinon.spy();
      const once = sinon.spy(() => window.removeHook(event, once));
      window.addHook(event, once);
      window.addHook(event, after);

      window.runHooks(event, {});
      window.runHooks(event, {});

      expect(once.calledOnce).to.be.true;
      expect(after.calledTwice).to.be.true;
    });

    it('leaves only the remaining handlers in window._hooks after a removal during the run', () => {
      const event = newEvent();
      const first = sinon.spy();
      const remover = () => window.removeHook(event, first);
      const after = sinon.spy();
      window.addHook(event, first);
      window.addHook(event, remover);
      window.addHook(event, after);

      window.runHooks(event, {});

      expect(first.calledOnce).to.be.true;
      expect(after.calledOnce).to.be.true;
      expect(window._hooks[event]).to.deep.equal([remover, after]);
    });

    it('still calls the next handlers when one removes itself after a nested run has ended', () => {
      const event = newEvent();
      const otherEvent = newEvent();
      window.addHook(otherEvent, () => {});
      const after = sinon.spy();
      const once = sinon.spy(() => window.removeHook(event, once));
      window.addHook(event, () => window.runHooks(otherEvent, {}));
      window.addHook(event, once);
      window.addHook(event, after);

      window.runHooks(event, {});

      expect(once.calledOnce).to.be.true;
      expect(after.calledOnce).to.be.true;
    });

    it('calls a handler added during the run from the next run on', () => {
      const event = newEvent();
      const added = sinon.spy();
      window.addHook(event, () => window.addHook(event, added));

      window.runHooks(event, {});
      expect(added.called).to.be.false;

      window.removeHook(event, window._hooks[event][0]);
      window.runHooks(event, {});
      expect(added.calledOnce).to.be.true;
    });

    it('calls a handler added after a removal in the same run from the next run on', () => {
      const event = newEvent();
      const removed = sinon.spy();
      const added = sinon.spy();
      window.addHook(event, () => {
        window.removeHook(event, removed);
        window.addHook(event, added);
      });
      window.addHook(event, removed);

      window.runHooks(event, {});
      expect(removed.called).to.be.false;
      expect(added.called).to.be.false;

      window.runHooks(event, {});
      expect(removed.called).to.be.false;
      expect(added.calledOnce).to.be.true;
    });

    it('does not call a handler removed by a nested run of the same event', () => {
      const event = newEvent();
      const removed = sinon.spy();
      window.addHook(event, (depth) => {
        if (depth === 0) {
          window.runHooks(event, 1);
        } else {
          window.removeHook(event, removed);
        }
      });
      window.addHook(event, removed);

      window.runHooks(event, 0);

      expect(removed.called).to.be.false;
    });
  });

  describe('legacy names', () => {
    it('keeps addHook, removeHook and runHooks as aliases of IITC.hooks', () => {
      expect(window.addHook).to.equal(IITC.hooks.on);
      expect(window.removeHook).to.equal(IITC.hooks.off);
      expect(window.runHooks).to.equal(IITC.hooks.fire);
    });
  });

  describe('legacy stubs', () => {
    it('keeps VALID_HOOKS as an array', () => {
      expect(window.VALID_HOOKS).to.be.an('array');
    });

    it('keeps pluginCreateHook callable', () => {
      expect(() => window.pluginCreateHook('pluginTest')).to.not.throw();
    });
  });
});
