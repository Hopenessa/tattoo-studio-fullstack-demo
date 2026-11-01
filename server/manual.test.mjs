import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.mjs";
const at = (h) => new Date(Date.now() + 86400000 + h * 3600000).toISOString();
const client = {
  kind: "session",
  name: "Manual client",
  idea: "Botanical sleeve",
  placement: "Arm",
  size: "20 cm",
  design: "custom",
  method: "instagram",
  contact: "@example",
  status: "confirmed",
  notes: "Agreed after consultation",
};
const save = (store, data) =>
  store.createManual({
    ...client,
    ...data,
    signature: store.previewManual(data).signature,
  });
test("manual sessions can reserve unpublished time and several intervals", () => {
  const store = createStore(":memory:");
  try {
    const result = save(store, {
      slotIds: [],
      intervals: [
        { start: at(0), end: at(1) },
        { start: at(2), end: at(3) },
      ],
    });
    const request = store.overview().requests.find((r) => r.id === result.id);
    assert.equal(request.status, "confirmed");
    assert.equal(request.slotIds.length, 2);
    assert.equal(store.available().length, 0);
    assert.equal(
      store.db
        .prepare("SELECT COUNT(*) AS n FROM telegram_outbox WHERE request_id=?")
        .get(result.id).n,
      1,
    );
    store.update(result.id, { status: "cancelled" });
    assert.equal(store.available().length, 2);
  } finally {
    store.db.close();
  }
});
test("overlapping free intervals are replaced in full and non-overlapping availability stays", () => {
  const store = createStore(":memory:");
  try {
    const removed = store.saveSlot(null, at(0), at(3)),
      retained = store.saveSlot(null, at(5), at(6));
    const data = { slotIds: [], intervals: [{ start: at(1), end: at(2) }] },
      preview = store.previewManual(data);
    assert.deepEqual(
      preview.removedSlots.map((s) => s.id),
      [removed],
    );
    const result = store.createManual({
      ...client,
      ...data,
      signature: preview.signature,
    });
    assert.equal(result.removedSlots[0].id, removed);
    assert.equal(store.overview().slots.length, 2);
    assert.equal(store.available()[0].id, retained);
  } finally {
    store.db.close();
  }
});
test("reserved conflicts reject the entire change without deleting other free intervals", () => {
  const store = createStore(":memory:");
  try {
    const free = store.saveSlot(null, at(0), at(1)),
      busy = store.saveSlot(null, at(3), at(4));
    store.create({ ...client, slotId: busy });
    assert.throws(
      () =>
        save(store, {
          slotIds: [],
          intervals: [
            { start: at(0), end: at(2) },
            { start: at(3), end: at(5) },
          ],
        }),
      /reserved session/,
    );
    assert.ok(store.available().some((s) => s.id === free));
    assert.equal(store.overview().requests.length, 1);
  } finally {
    store.db.close();
  }
});
test("a changed free interval or competing reservation invalidates the reviewed plan", () => {
  const store = createStore(":memory:");
  try {
    const free = store.saveSlot(null, at(0), at(3));
    const data = { slotIds: [], intervals: [{ start: at(1), end: at(2) }] },
      preview = store.previewManual(data);
    store.saveSlot(free, at(0), at(4));
    assert.throws(
      () =>
        store.createManual({
          ...client,
          ...data,
          signature: preview.signature,
        }),
      /schedule has changed/,
    );
    const current = store.previewManual(data);
    store.create({ ...client, slotId: free });
    assert.throws(
      () =>
        store.createManual({
          ...client,
          ...data,
          signature: current.signature,
        }),
      /reserved session/,
    );
    assert.equal(store.overview().requests.length, 1);
  } finally {
    store.db.close();
  }
});
test("consultation conversion copies client data, closes only on success and records the link", () => {
  const store = createStore(":memory:");
  try {
    const consultationId = store.create({ ...client, kind: "consultation" });
    const free = store.saveSlot(null, at(0), at(1)),
      data = { slotIds: [free], intervals: [], consultationId };
    const result = save(store, data);
    assert.equal(
      store.overview().requests.find((r) => r.id === consultationId).status,
      "completed",
    );
    assert.equal(
      store.overview().requests.find((r) => r.id === result.id).contact,
      client.contact,
    );
    assert.ok(
      store.db
        .prepare("SELECT details FROM booking_audit WHERE request_id=?")
        .get(consultationId)
        .details.includes(result.id),
    );
    assert.throws(
      () =>
        save(store, {
          slotIds: [],
          intervals: [{ start: at(2), end: at(3) }],
          consultationId,
        }),
      /consultation is already closed/,
    );
    assert.equal(store.overview().requests.length, 2);
  } finally {
    store.db.close();
  }
});
