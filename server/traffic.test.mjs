import test from "node:test";
import assert from "node:assert/strict";
import { createLimiter, createTrafficGuard } from "./traffic.mjs";
import { createStore } from "./store.mjs";
import { createSecurity, hashPassword } from "./security.mjs";

test("public and admin traffic have separate global, peer and action budgets", () => {
  const traffic = createTrafficGuard();
  for (let i = 0; i < 1200; i++) traffic("/api/availability", "client-" + i);
  assert.throws(() => traffic("/api/events", "new-client"), { status: 429 });
  assert.doesNotThrow(() => traffic("/api/admin", "new-client"));
  const peers = createTrafficGuard();
  for (let i = 0; i < 240; i++) peers("/api/availability", "shared-ip");
  assert.throws(() => peers("/api/availability", "shared-ip"), { status: 429 });
  assert.doesNotThrow(() => peers("/api/admin/login", "shared-ip"));
  assert.doesNotThrow(() => peers("/api/availability", "different-ip"));
});

test("temporary limits expire and do not evict active limits when capacity is reached", () => {
  let time = 0;
  const limit = createLimiter({ now: () => time, capacity: 2 });
  limit("a", 1, 1000);
  limit("b", 1, 1000);
  assert.throws(() => limit("a", 1, 1000), { status: 429, retryAfter: 1 });
  assert.throws(() => limit("c", 1, 1000), { status: 503 });
  time = 1000;
  assert.doesNotThrow(() => limit("c", 1, 1000));
  assert.doesNotThrow(() => limit("a", 1, 1000));
});

test("password verification rejects excess work and invalidates in-flight results after password changes", async () => {
  const store = createStore(":memory:");
  store.setSetting("password", hashPassword("test-password-123"));
  const security = createSecurity(store);
  try {
    const first = security.verify("test-password-123");
    const second = security.verify("wrong");
    await assert.rejects(security.verify("test-password-123"), { status: 503 });
    store.setSetting("password", hashPassword("replacement-password-123"));
    assert.deepEqual(await Promise.all([first, second]), [false, false]);
    assert.equal(await security.verify("replacement-password-123"), true);
  } finally {
    store.db.close();
  }
});
