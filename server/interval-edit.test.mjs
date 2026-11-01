import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.mjs";
const at = (h) => new Date(Date.now() + 86400000 + h * 3600000).toISOString();
const client = {
  kind: "session",
  name: "Client",
  idea: "Test",
  placement: "Arm",
  size: "10 cm",
  design: "custom",
  method: "instagram",
  contact: "@example",
};
function fixture() {
  const s = createStore(":memory:");
  const first = s.saveSlot(null, at(0), at(1)),
    second = s.saveSlot(null, at(2), at(3));
  const id = s.create({ ...client, slotId: first });
  s.update(id, { slotIds: [first, second], status: "confirmed" });
  return { s, id, first, second };
}
test("existing session can start earlier, capture its break and merge its own intervals", () => {
  const { s, id, first, second } = fixture();
  try {
    const data = { slotIds: [], intervals: [{ start: at(-1), end: at(3) }] },
      preview = s.previewIntervals(id, data);
    s.editIntervals(id, { ...data, signature: preview.signature });
    const request = s.overview().requests.find((r) => r.id === id);
    assert.equal(request.slotIds.length, 1);
    assert.equal(request.status, "confirmed");
    assert.ok(
      !s
        .overview()
        .slots.some((slot) => slot.id === first || slot.id === second),
    );
    assert.equal(s.available().length, 0);
    assert.equal(s.overview().slots[0].start, data.intervals[0].start);
  } finally {
    s.db.close();
  }
});
test("resizing may replace free intervals but cannot touch another reserved session", () => {
  const { s, id, first, second } = fixture();
  try {
    const free = s.saveSlot(null, at(4), at(5)),
      busy = s.saveSlot(null, at(6), at(7));
    s.create({ ...client, slotId: busy });
    assert.throws(
      () =>
        s.previewIntervals(id, {
          slotIds: [],
          intervals: [{ start: at(0), end: at(7) }],
        }),
      /reserved session/,
    );
    assert.ok(s.available().some((slot) => slot.id === free));
    assert.deepEqual(
      s
        .overview()
        .requests.find((r) => r.id === id)
        .slotIds.sort(),
      [first, second].sort(),
    );
    const data = { slotIds: [], intervals: [{ start: at(0), end: at(5) }] },
      preview = s.previewIntervals(id, data);
    assert.equal(preview.removedSlots[0].id, free);
    s.editIntervals(id, { ...data, signature: preview.signature });
    assert.ok(!s.overview().slots.some((slot) => slot.id === free));
    assert.equal(
      s.overview().requests.find((r) => r.id !== id).slotIds[0],
      busy,
    );
  } finally {
    s.db.close();
  }
});
test("interval edit detects changed sessions and competing bookings without partial changes", () => {
  const { s, id, first, second } = fixture();
  try {
    const free = s.saveSlot(null, at(4), at(5)),
      data = { slotIds: [], intervals: [{ start: at(-1), end: at(5) }] },
      preview = s.previewIntervals(id, data);
    s.update(id, { notes: "Changed elsewhere" });
    assert.throws(
      () => s.editIntervals(id, { ...data, signature: preview.signature }),
      /session has changed/,
    );
    const current = s.previewIntervals(id, data);
    s.create({ ...client, slotId: free });
    assert.throws(
      () => s.editIntervals(id, { ...data, signature: current.signature }),
      /reserved session/,
    );
    assert.deepEqual(
      s
        .overview()
        .requests.find((r) => r.id === id)
        .slotIds.sort(),
      [first, second].sort(),
    );
  } finally {
    s.db.close();
  }
});
test("session intervals can move to another day while preserving unedited own intervals", () => {
  const { s, id, first, second } = fixture();
  try {
    const data = {
        slotIds: [second],
        intervals: [{ start: at(30), end: at(32) }],
      },
      preview = s.previewIntervals(id, data);
    s.editIntervals(id, { ...data, signature: preview.signature });
    const r = s.overview().requests.find((r) => r.id === id);
    assert.equal(r.slotIds.length, 2);
    assert.ok(r.slotIds.includes(second));
    assert.ok(!s.overview().slots.some((slot) => slot.id === first));
  } finally {
    s.db.close();
  }
});
