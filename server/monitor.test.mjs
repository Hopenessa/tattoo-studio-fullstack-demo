import test from "node:test";
import assert from "node:assert/strict";
import { assessHealth, notifyHealth } from "./monitor.mjs";

test("health thresholds detect stale backups, bot failure and low storage independently", () => {
  const now = Date.parse("2026-10-31T12:00:00Z");
  const good = {
    api: true,
    database: true,
    poll: new Date(now - 30000).toISOString(),
    backup: new Date(now - 3600000).toISOString(),
    drive: { ok: true, completed: new Date(now - 86400000).toISOString() },
    freeBytes: 10 * 1024 ** 3,
    freeRatio: 0.5,
    freeInodeRatio: 0.5,
  };
  assert.ok(Object.values(assessHealth(good, now)).every((x) => !x));
  const bad = assessHealth(
    {
      ...good,
      poll: null,
      backup: "invalid",
      drive: { ok: false },
      freeBytes: 1024,
      freeInodeRatio: 0.01,
      deliveryFailed: true,
    },
    now,
  );
  for (const key of [
    "bot",
    "localBackup",
    "driveBackup",
    "disk",
    "inodes",
    "delivery",
  ])
    assert.equal(bad[key], true);
  assert.equal(bad.api, false);
  assert.equal(
    assessHealth(
      {
        ...good,
        drive: {
          ok: true,
          completed: new Date(now - 31 * 3600000).toISOString(),
        },
      },
      now,
    ).driveBackup,
    true,
  );
});

test("alerts are sent once per incident and once after recovery; failed sends remain retryable", async () => {
  const sent = [];
  const send = async (text) => sent.push(text);
  let state = await notifyHealth({ bot: true }, {}, send);
  state = await notifyHealth({ bot: true }, state, send);
  assert.equal(sent.length, 1);
  state = await notifyHealth({ bot: false }, state, send);
  assert.equal(sent.length, 2);
  assert.match(sent[1], /recovery/);
  state = await notifyHealth({ bot: false }, state, send);
  assert.equal(sent.length, 2);
  await assert.rejects(
    notifyHealth({ bot: true }, state, async () => {
      throw Error("offline");
    }),
  );
  assert.equal(state.bot.notified, false);
  await notifyHealth({ bot: true }, state, send);
  assert.equal(sent.length, 3);
});
