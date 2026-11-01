import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createStore } from "./store.mjs";
import { createLiveUpdates } from "./live.mjs";
import { createSecurity, digest } from "./security.mjs";

class Response extends EventEmitter {
  chunks = [];
  ended = false;
  writeHead(status, headers) {
    this.status = status;
    this.headers = headers;
  }
  flushHeaders() {}
  write(chunk) {
    this.chunks.push(chunk);
  }
  end() {
    this.ended = true;
    this.emit("close");
  }
}
test("live snapshots update availability, keep client data private and revoke signed-out streams", () => {
  const store = createStore(":memory:"),
    live = createLiveUpdates(store, "America/Detroit");
  try {
    const token = createSecurity(store).session({
      agent: "Test",
      ip: "127.0.0.1",
    });
    const pub = new Response(),
      admin = new Response();
    live.subscribe({}, pub);
    live.subscribe({}, admin, digest(token));
    live.tick();
    assert.equal(pub.headers["Content-Type"], "text/event-stream");
    const slotId = store.saveSlot(
      null,
      new Date(Date.now() + 86400000).toISOString(),
      new Date(Date.now() + 90000000).toISOString(),
    );
    live.tick();
    assert.ok(pub.chunks.at(-1).includes(slotId));
    const requestId = store.create({
      kind: "session",
      slotId,
      name: "PRIVATE CLIENT",
      idea: "PRIVATE IDEA",
      placement: "Arm",
      size: "10 cm",
      design: "custom",
      method: "phone",
      contact: "+10000000000",
    });
    live.tick();
    assert.ok(pub.chunks.at(-1).includes('"slots":[]'));
    assert.ok(!pub.chunks.join("").includes("PRIVATE"));
    assert.ok(!pub.chunks.join("").includes(requestId));
    const publicCount = pub.chunks.length,
      adminCount = admin.chunks.length;
    store.update(requestId, { status: "confirmed" });
    live.tick();
    assert.equal(pub.chunks.length, publicCount);
    assert.equal(admin.chunks.length, adminCount + 1);
    store.update(requestId, { status: "cancelled" });
    live.tick();
    assert.ok(pub.chunks.at(-1).includes(slotId));
    store.db.exec("DELETE FROM sessions");
    live.tick();
    assert.ok(admin.ended);
    assert.ok(admin.chunks.at(-1).includes("signed-out"));
    pub.end();
    const count = pub.chunks.length;
    live.tick();
    assert.equal(pub.chunks.length, count);
  } finally {
    live.close();
    store.db.close();
  }
});

test("live connection limits release capacity and disconnect slow readers", () => {
  const store = createStore(":memory:"),
    live = createLiveUpdates(store, "America/Detroit");
  try {
    const req = { socket: { remoteAddress: "test-ip" } };
    const responses = Array.from({ length: 6 }, () => new Response());
    for (const response of responses) live.subscribe(req, response);
    assert.throws(() => live.subscribe(req, new Response()), { status: 429 });
    responses[0].end();
    const slow = new Response();
    slow.write = () => false;
    slow.destroy = () => slow.end();
    live.subscribe(req, slow);
    assert.equal(slow.ended, true);
    assert.doesNotThrow(() => live.subscribe(req, new Response()));
  } finally {
    live.close();
    store.db.close();
  }
});

test("public live connection saturation does not consume the admin allowance", () => {
  const store = createStore(":memory:"),
    live = createLiveUpdates(store, "America/Detroit");
  try {
    const req = { socket: { remoteAddress: "127.0.0.1" } };
    for (let i = 0; i < 6; i++) live.subscribe(req, new Response());
    assert.throws(() => live.subscribe(req, new Response()), { status: 429 });
    const token = createSecurity(store).session({
      agent: "Test",
      ip: "127.0.0.1",
    });
    assert.doesNotThrow(() =>
      live.subscribe(req, new Response(), digest(token)),
    );
  } finally {
    live.close();
    store.db.close();
  }
});
