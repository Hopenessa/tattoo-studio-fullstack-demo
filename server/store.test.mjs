import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.mjs";
const date = (hour) =>
  new Date(Date.now() + 86400000 + hour * 3600000).toISOString();
const client = {
  kind: "session",
  name: "Test client",
  idea: "Flowers",
  placement: "Arm",
  size: "10 cm",
  design: "custom",
  method: "instagram",
  contact: "@example",
};

test("closing a booking and assigning intervals in one request is rejected atomically", () => {
  const store = createStore(":memory:");
  try {
    const a = store.saveSlot(null, date(0), date(1));
    const b = store.saveSlot(null, date(2), date(3));
    const id = store.create({ ...client, slotId: a });
    for (const status of ["cancelled", "completed"])
      assert.throws(
        () => store.update(id, { status, slotIds: [b] }),
        /active session/,
      );
    const unchanged = store.overview().requests.find((r) => r.id === id);
    assert.equal(unchanged.status, "pending");
    assert.deepEqual(unchanged.slotIds, [a]);
    assert.equal(store.available()[0].id, b);
    store.update(id, { status: "cancelled" });
    assert.equal(store.available().length, 2);
  } finally {
    store.db.close();
  }
});
test("booking reserves immediately, rejects a competing request and cancellation releases time", () => {
  const store = createStore(":memory:");
  try {
    const slotId = store.saveSlot(null, date(0), date(1));
    const id = store.create({ ...client, slotId });
    assert.equal(store.available().length, 0);
    assert.throws(
      () => store.create({ ...client, slotId }),
      /no longer available/,
    );
    assert.equal(store.overview().requests.length, 1);
    store.update(id, { status: "confirmed" });
    assert.equal(store.available().length, 0);
    store.update(id, { status: "cancelled" });
    assert.equal(store.available().length, 1);
  } finally {
    store.db.close();
  }
});
test("multi-interval move is atomic and reserved intervals cannot be edited or deleted", () => {
  const store = createStore(":memory:");
  try {
    const a = store.saveSlot(null, date(0), date(1)),
      b = store.saveSlot(null, date(2), date(3)),
      c = store.saveSlot(null, date(4), date(5));
    const first = store.create({ ...client, slotId: a }),
      second = store.create({ ...client, slotId: b });
    assert.throws(
      () => store.update(first, { slotIds: [c, b] }),
      /just been reserved/,
    );
    assert.deepEqual(
      store.overview().requests.find((r) => r.id === first).slotIds,
      [a],
    );
    assert.equal(store.available()[0].id, c);
    store.update(first, { slotIds: [a, c] });
    assert.equal(store.available().length, 0);
    assert.throws(
      () => store.saveSlot(a, date(6), date(7)),
      /cannot be edited/,
    );
    assert.throws(() => store.deleteSlot(c), /reserved/);
    store.update(first, { slotIds: [c] });
    assert.equal(store.available()[0].id, a);
    assert.deepEqual(
      store.overview().requests.find((r) => r.id === second).slotIds,
      [b],
    );
  } finally {
    store.db.close();
  }
});
test("consultations reserve no time and overlapping intervals are rejected", () => {
  const store = createStore(":memory:");
  try {
    store.saveSlot(null, date(0), date(2));
    assert.throws(() => store.saveSlot(null, date(1), date(3)), /overlaps/);
    const id = store.create({ ...client, kind: "consultation" });
    assert.equal(store.available().length, 1);
    assert.throws(
      () => store.update(id, { slotIds: ["anything"] }),
      /active session/,
    );
    store.update(id, { status: "completed" });
    assert.equal(store.overview().requests[0].status, "completed");
  } finally {
    store.db.close();
  }
});
