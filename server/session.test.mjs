import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.mjs";
import { createSecurity, digest } from "./security.mjs";
import { activeSession, IDLE_TIMEOUT } from "./session.mjs";
import { createLiveUpdates } from "./live.mjs";
import { EventEmitter } from "node:events";

test("idle sessions expire at 30 minutes, reads do not extend them and activity cannot revive them", () => {
  const store = createStore(":memory:");
  try {
    const token = createSecurity(store).session({ agent: "Test", ip: "test" });
    const id = digest(token);
    const start = Date.now();
    store.db
      .prepare("UPDATE sessions SET seen=? WHERE id=?")
      .run(new Date(start).toISOString(), id);
    assert.ok(activeSession(store.db, id, start + IDLE_TIMEOUT - 1));
    assert.equal(activeSession(store.db, id, start + IDLE_TIMEOUT), undefined);
    assert.equal(
      activeSession(store.db, id, start + IDLE_TIMEOUT + 1),
      undefined,
    );
    assert.equal(
      store.db.prepare("SELECT seen FROM sessions WHERE id=?").get(id).seen,
      new Date(start).toISOString(),
    );
    store.db
      .prepare("UPDATE sessions SET seen=? WHERE id=?")
      .run(new Date(start + 60000).toISOString(), id);
    assert.ok(activeSession(store.db, id, start + IDLE_TIMEOUT));
  } finally {
    store.db.close();
  }
});

test("an idle admin stream signs out even while live updates remain connected", () => {
  const store = createStore(":memory:");
  const live = createLiveUpdates(store, "America/Detroit");
  try {
    const token = createSecurity(store).session({ agent: "Test", ip: "test" });
    const id = digest(token);
    const res = new EventEmitter();
    let ended = false;
    const chunks = [];
    res.writeHead = () => {};
    res.flushHeaders = () => {};
    res.write = (chunk) => {
      chunks.push(chunk);
      return true;
    };
    res.end = () => {
      ended = true;
      res.emit("close");
    };
    live.subscribe({}, res, id);
    store.db
      .prepare("UPDATE sessions SET seen=? WHERE id=?")
      .run(new Date(Date.now() - IDLE_TIMEOUT - 1).toISOString(), id);
    live.tick();
    assert.equal(ended, true);
    assert.ok(chunks.join("").includes("signed-out"));
  } finally {
    live.close();
    store.db.close();
  }
});
