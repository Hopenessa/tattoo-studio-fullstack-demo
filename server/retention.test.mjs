import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.mjs";
import {
  initializeRetention,
  retentionCandidates,
  purgeExpiredClients,
} from "./retention.mjs";

test("retention preserves active requests and future reservations, purges associated private data", () => {
  const { db } = createStore(":memory:");
  try {
    const insert =
      db.prepare(`INSERT INTO requests(id,kind,name,idea,placement,size,design,method,contact,status,notes,created,closed_at)
      VALUES(?,?,'Private name','Private idea','','','own','phone','123',?,'Private notes','2020-01-01T00:00:00.000Z',?)`);
    insert.run("old", "session", "completed", "2024-01-01T00:00:00.000Z");
    insert.run("recent", "session", "completed", "2025-12-01T00:00:00.000Z");
    insert.run("cancelled", "session", "cancelled", "2025-10-03T00:00:00.000Z");
    insert.run(
      "consultation",
      "consultation",
      "completed",
      "2025-10-03T00:00:00.000Z",
    );
    insert.run("active", "session", "pending", null);
    insert.run("future", "session", "completed", "2024-01-01T00:00:00.000Z");
    db.prepare(
      "INSERT INTO slots VALUES('future-slot','2027-01-01','2027-01-02')",
    ).run();
    db.prepare("INSERT INTO reservations VALUES('future-slot','future')").run();
    db.prepare(
      "INSERT INTO booking_audit(request_id,created,details) VALUES('old','2024-01-01','private')",
    ).run();
    db.prepare("INSERT INTO telegram_cards VALUES('old',1)").run();
    db.prepare(
      "INSERT INTO telegram_outbox(id,kind,request_id,payload) VALUES('job','card','old','{}')",
    ).run();
    db.prepare("INSERT INTO telegram_actions VALUES('action',?,0)").run(
      JSON.stringify({ requestId: "old" }),
    );
    const now = new Date("2026-01-01T00:00:00.000Z");
    assert.equal(retentionCandidates(db, now).length, 3);
    assert.equal(purgeExpiredClients(db, now), 3);
    assert.deepEqual(
      db
        .prepare("SELECT id FROM requests ORDER BY id")
        .all()
        .map((r) => r.id),
      ["active", "future", "recent"],
    );
    for (const table of [
      "booking_audit",
      "telegram_cards",
      "telegram_outbox",
      "telegram_actions",
    ])
      assert.equal(db.prepare(`SELECT count(*) n FROM ${table}`).get().n, 0);
    assert.equal(purgeExpiredClients(db, now), 0);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  } finally {
    db.close();
  }
});

test("closure clock is recorded once and historical records get a conservative migration date", () => {
  const store = createStore(":memory:");
  try {
    const id = store.create({
      kind: "consultation",
      name: "Test",
      idea: "Test",
      placement: "",
      size: "",
      design: "own",
      method: "phone",
      contact: "123",
    });
    store.update(id, { status: "completed" });
    const closed = store.db
      .prepare("SELECT closed_at FROM requests WHERE id=?")
      .get(id).closed_at;
    assert.ok(Number.isFinite(Date.parse(closed)));
    store.update(id, { notes: "Changed note" });
    assert.equal(
      store.db.prepare("SELECT closed_at FROM requests WHERE id=?").get(id)
        .closed_at,
      closed,
    );
    store.db.prepare("UPDATE requests SET closed_at=NULL WHERE id=?").run(id);
    initializeRetention(store.db, new Date("2026-10-31T00:00:00.000Z"));
    assert.equal(
      store.db.prepare("SELECT closed_at FROM requests WHERE id=?").get(id)
        .closed_at,
      "2026-10-31T00:00:00.000Z",
    );
  } finally {
    store.db.close();
  }
});
