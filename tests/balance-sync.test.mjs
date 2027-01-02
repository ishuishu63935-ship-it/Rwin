import test from "node:test";
import assert from "node:assert/strict";
import { createBalanceSync } from "../js/balance-sync.js";

function fakeClock() {
  let now = 0;
  const timers = [];
  return {
    now: () => now,
    advance(ms) {
      now += ms;
      const due = timers.filter((item) => item.at <= now);
      due.forEach((item) => {
        timers.splice(timers.indexOf(item), 1);
        item.fn();
      });
    },
    setTimer(fn, ms) {
      const item = { at: now + ms, fn };
      timers.push(item);
      return item;
    },
    clearTimer(item) {
      const index = timers.indexOf(item);
      if (index >= 0) timers.splice(index, 1);
    }
  };
}

test("queues writes and saves at most once per interval", async () => {
  const clock = fakeClock();
  const writes = [];
  const sync = createBalanceSync({
    save: async (value) => { writes.push(value); },
    now: clock.now,
    intervalMs: 30000,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer
  });

  sync.markSynced(10000);
  sync.queue(9900);
  sync.queue(9800);
  sync.queue(9700);
  assert.deepEqual(writes, []);

  clock.advance(29999);
  assert.deepEqual(writes, []);
  clock.advance(1);
  await sync.flush();
  assert.deepEqual(writes, [9700]);

  sync.queue(9600);
  clock.advance(30000);
  await sync.flush();
  assert.deepEqual(writes, [9700, 9600]);
});

test("flush writes immediately and skips unchanged balances", async () => {
  const writes = [];
  const sync = createBalanceSync({
    save: async (value) => { writes.push(value); }
  });
  sync.markSynced(10000);
  sync.queue(8800);
  await sync.flush();
  await sync.flush();
  assert.deepEqual(writes, [8800]);
});

test("reset writes immediately and stale saves cannot overwrite it", async () => {
  const writes = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let first = true;
  const sync = createBalanceSync({
    save: async (value) => {
      writes.push(value);
      if (first) {
        first = false;
        await gate;
      }
    }
  });

  sync.markSynced(10000);
  sync.queue(7500);
  const flushing = sync.flush();
  await Promise.resolve();
  const resetting = sync.saveNow(10000);
  release();
  await flushing;
  await resetting;
  assert.equal(writes.at(-1), 10000);
  assert.equal(sync.getLastSaved(), 10000);
  assert.equal(sync.hasUnsaved(), false);
});
