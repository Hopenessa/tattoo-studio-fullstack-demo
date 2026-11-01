import test from "node:test";
import assert from "node:assert/strict";
import { startTelegramWithRetry } from "./telegram-start.mjs";

test("temporary startup failures retry until Telegram connects", async () => {
  let attempts = 0,
    waits = 0,
    errors = 0;
  const bot = {
    start: async () => {
      if (++attempts < 3) throw new Error("offline");
    },
    status: () => ({ connected: false }),
  };
  await startTelegramWithRetry(bot, {
    wait: async () => {
      waits++;
    },
    onError: () => {
      errors++;
    },
  });
  assert.equal(attempts, 3);
  assert.equal(waits, 2);
  assert.equal(errors, 2);
});

test("a menu failure after connection does not start a second poller", async () => {
  let attempts = 0;
  const bot = {
    start: async () => {
      attempts++;
      throw new Error("menu failed");
    },
    status: () => ({ connected: true }),
  };
  await startTelegramWithRetry(bot, {
    wait: async () => {
      assert.fail("Do not restart an active poller");
    },
    onError: () => {},
  });
  assert.equal(attempts, 1);
});
