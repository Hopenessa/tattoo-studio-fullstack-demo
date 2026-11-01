import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash } from "node:crypto";
import { initializeRetention } from "./retention.mjs";

export function createStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY,start TEXT NOT NULL,end TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,kind TEXT NOT NULL,name TEXT NOT NULL,idea TEXT NOT NULL,placement TEXT NOT NULL,size TEXT NOT NULL,design TEXT NOT NULL,method TEXT NOT NULL,contact TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',notes TEXT NOT NULL DEFAULT '',created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reservations(slot_id TEXT PRIMARY KEY REFERENCES slots(id),request_id TEXT NOT NULL REFERENCES requests(id));
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,name TEXT NOT NULL,agent TEXT NOT NULL,ip TEXT NOT NULL,created TEXT NOT NULL,seen TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS telegram_outbox(id TEXT PRIMARY KEY,kind TEXT NOT NULL,request_id TEXT,payload TEXT NOT NULL DEFAULT '{}',revision INTEGER NOT NULL DEFAULT 0,sent INTEGER NOT NULL DEFAULT 0,attempts INTEGER NOT NULL DEFAULT 0,next_attempt INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS telegram_cards(request_id TEXT PRIMARY KEY,message_id INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS telegram_actions(id TEXT PRIMARY KEY,payload TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY,secret_hash TEXT NOT NULL,kind TEXT NOT NULL,context TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery_codes(hash TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS booking_audit(id INTEGER PRIMARY KEY,request_id TEXT NOT NULL,created TEXT NOT NULL,details TEXT NOT NULL);`);
  if (
    !db
      .prepare("PRAGMA table_info(requests)")
      .all()
      .some((c) => c.name === "revision")
  )
    db.exec(
      "ALTER TABLE requests ADD COLUMN revision INTEGER NOT NULL DEFAULT 0",
    );
  initializeRetention(db);
  const getSetting = (key) =>
    db.prepare("SELECT value FROM settings WHERE key=?").get(key)?.value;
  const setSetting = (key, value) =>
    db
      .prepare(
        "INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(key, String(value));
  const enqueue = (
    kind,
    requestId = null,
    payload = {},
    revision = 0,
    key = randomUUID(),
  ) =>
    db
      .prepare(
        "INSERT OR IGNORE INTO telegram_outbox(id,kind,request_id,payload,revision) VALUES(?,?,?,?,?)",
      )
      .run(key, kind, requestId, JSON.stringify(payload), revision);
  const allSlots = () => db.prepare("SELECT * FROM slots ORDER BY start").all();
  const transaction = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  const fail = (message) => {
    throw Object.assign(new Error(message), { status: 409 });
  };
  function interval(start, end, except) {
    if (
      !Number.isFinite(Date.parse(start)) ||
      !Number.isFinite(Date.parse(end)) ||
      Date.parse(start) <= Date.now() ||
      Date.parse(end) <= Date.parse(start) ||
      Date.parse(end) - Date.parse(start) > 24 * 3600000
    )
      fail("Choose a future interval, up to 24 hours long.");
    start = new Date(start).toISOString();
    end = new Date(end).toISOString();
    if (
      db
        .prepare("SELECT id FROM slots WHERE start < ? AND end > ? AND id != ?")
        .get(end, start, except || "")
    )
      fail("This interval overlaps another interval.");
    return [start, end];
  }
  function manualPlan(data, requestId = null) {
    const source = requestId
      ? db.prepare("SELECT * FROM requests WHERE id=?").get(requestId)
      : null;
    if (
      requestId &&
      (!source ||
        source.kind !== "session" ||
        !["pending", "confirmed"].includes(source.status))
    )
      fail("This session is no longer active.");
    if (
      !Array.isArray(data.slotIds) ||
      !Array.isArray(data.intervals) ||
      data.slotIds.length + data.intervals.length > 20 ||
      (!data.slotIds.length && !data.intervals.length)
    )
      fail("Choose at least one interval (up to 20).");
    const custom = data.intervals.map((s) => {
      if (
        !s ||
        !Number.isFinite(Date.parse(s.start)) ||
        !Number.isFinite(Date.parse(s.end)) ||
        Date.parse(s.start) <= Date.now() ||
        Date.parse(s.end) <= Date.parse(s.start) ||
        Date.parse(s.end) - Date.parse(s.start) > 86400000
      )
        fail("Choose future intervals, up to 24 hours each.");
      return {
        start: new Date(s.start).toISOString(),
        end: new Date(s.end).toISOString(),
      };
    });
    const overlaps = (a, b) => a.start < b.end && a.end > b.start;
    if (
      custom.some((s, i) =>
        custom.some((other, j) => i !== j && overlaps(s, other)),
      )
    )
      fail("The new session intervals overlap each other.");
    let selected = [...new Set(data.slotIds)].map((id) => {
      const slot = db.prepare("SELECT * FROM slots WHERE id=?").get(id);
      if (
        !slot ||
        Date.parse(slot.start) <= Date.now() ||
        (db
          .prepare("SELECT request_id FROM reservations WHERE slot_id=?")
          .get(id)?.request_id &&
          db
            .prepare("SELECT request_id FROM reservations WHERE slot_id=?")
            .get(id)?.request_id !== requestId)
      )
        fail("A selected interval is no longer available.");
      return slot;
    });
    const removed = new Map();
    const overwritten = new Set();
    for (const s of custom)
      for (const existing of db
        .prepare("SELECT * FROM slots WHERE start<? AND end>?")
        .all(s.end, s.start)) {
        const owner = db
          .prepare("SELECT request_id FROM reservations WHERE slot_id=?")
          .get(existing.id)?.request_id;
        if (owner && owner !== requestId)
          fail(
            "The new time overlaps a reserved session. Choose another interval.",
          );
        overwritten.add(existing.id);
        if (!owner) removed.set(existing.id, existing);
      }
    selected = selected.filter((s) => !overwritten.has(s.id));
    const plan = {
      intervals: [...selected, ...custom].sort((a, b) =>
        a.start.localeCompare(b.start),
      ),
      removedSlots: [...removed.values()].sort((a, b) =>
        a.id.localeCompare(b.id),
      ),
      ...(source
        ? {
            sourceRevision: source.revision,
            replacedSessionSlots: db
              .prepare(
                "SELECT slots.* FROM slots JOIN reservations ON slots.id=reservations.slot_id WHERE request_id=?",
              )
              .all(requestId)
              .filter((s) => !selected.some((kept) => kept.id === s.id)),
          }
        : {}),
    };
    return {
      ...plan,
      signature: createHash("sha256")
        .update(JSON.stringify(plan))
        .digest("hex"),
    };
  }
  return {
    db,
    getSetting,
    previewManual: manualPlan,
    previewIntervals(id, data) {
      return manualPlan(data, id);
    },
    editIntervals(id, data) {
      return transaction(() => {
        const plan = manualPlan(data, id);
        if (data.signature !== plan.signature)
          fail(
            "The schedule or session has changed. Review the new times again.",
          );
        db.prepare("DELETE FROM reservations WHERE request_id=?").run(id);
        for (const s of [...plan.removedSlots, ...plan.replacedSessionSlots])
          db.prepare("DELETE FROM slots WHERE id=?").run(s.id);
        for (const s of plan.intervals) {
          const slotId = s.id || randomUUID();
          if (!s.id)
            db.prepare("INSERT INTO slots VALUES(?,?,?)").run(
              slotId,
              s.start,
              s.end,
            );
          db.prepare("INSERT INTO reservations VALUES(?,?)").run(slotId, id);
        }
        db.prepare("UPDATE requests SET revision=revision+1 WHERE id=?").run(
          id,
        );
        db.prepare(
          "INSERT INTO booking_audit(request_id,created,details) VALUES(?,?,?)",
        ).run(
          id,
          new Date().toISOString(),
          JSON.stringify({ editedIntervals: plan }),
        );
        enqueue("booking", id, {}, plan.sourceRevision + 1);
        return { removedSlots: plan.removedSlots };
      });
    },
    createManual(data) {
      return transaction(() => {
        const plan = manualPlan(data);
        if (data.signature !== plan.signature)
          fail(
            "The schedule has changed. Review the session again before saving.",
          );
        let consultation = null;
        if (data.consultationId) {
          consultation = db
            .prepare("SELECT * FROM requests WHERE id=?")
            .get(data.consultationId);
          if (
            !consultation ||
            consultation.kind !== "consultation" ||
            consultation.status !== "pending"
          )
            fail("This consultation is already closed or has changed.");
        }
        const id = randomUUID(),
          now = new Date().toISOString();
        for (const s of plan.removedSlots)
          db.prepare("DELETE FROM slots WHERE id=?").run(s.id);
        db.prepare(
          "INSERT INTO requests(id,kind,name,idea,placement,size,design,method,contact,status,notes,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        ).run(
          id,
          "session",
          data.name,
          data.idea,
          data.placement,
          data.size,
          data.design,
          data.method,
          data.contact,
          data.status,
          data.notes || "",
          now,
        );
        for (const s of plan.intervals) {
          const slotId = s.id || randomUUID();
          if (!s.id)
            db.prepare("INSERT INTO slots VALUES(?,?,?)").run(
              slotId,
              s.start,
              s.end,
            );
          db.prepare("INSERT INTO reservations VALUES(?,?)").run(slotId, id);
        }
        if (consultation) {
          db.prepare(
            "UPDATE requests SET status='completed',revision=revision+1 WHERE id=?",
          ).run(consultation.id);
          enqueue("booking", consultation.id, {}, consultation.revision + 1);
          db.prepare(
            "INSERT INTO booking_audit(request_id,created,details) VALUES(?,?,?)",
          ).run(consultation.id, now, JSON.stringify({ convertedTo: id }));
        }
        db.prepare(
          "INSERT INTO booking_audit(request_id,created,details) VALUES(?,?,?)",
        ).run(
          id,
          now,
          JSON.stringify({
            manual: true,
            consultationId: consultation?.id,
            intervals: plan.intervals,
            replacedSlots: plan.removedSlots,
          }),
        );
        enqueue("booking", id);
        return { id, removedSlots: plan.removedSlots };
      });
    },
    setSetting,
    enqueue,
    transaction,
    available: () =>
      db
        .prepare(
          "SELECT * FROM slots WHERE start > ? AND id NOT IN (SELECT slot_id FROM reservations) ORDER BY start",
        )
        .all(new Date().toISOString()),
    overview: () => ({
      slots: allSlots(),
      requests: db
        .prepare("SELECT * FROM requests ORDER BY created DESC")
        .all()
        .map((r) => ({
          ...r,
          slotIds: db
            .prepare("SELECT slot_id FROM reservations WHERE request_id=?")
            .all(r.id)
            .map((s) => s.slot_id),
        })),
    }),
    saveSlot(id, start, end) {
      return transaction(() => {
        if (id && !db.prepare("SELECT id FROM slots WHERE id=?").get(id))
          fail("Interval not found.");
        if (
          id &&
          db.prepare("SELECT slot_id FROM reservations WHERE slot_id=?").get(id)
        )
          fail(
            "Reserved intervals cannot be edited. Change the booking first.",
          );
        const times = interval(start, end, id);
        const key = id || randomUUID();
        db.prepare(
          "INSERT INTO slots VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET start=excluded.start,end=excluded.end",
        ).run(key, ...times);
        return key;
      });
    },
    deleteSlot(id) {
      if (
        db.prepare("SELECT slot_id FROM reservations WHERE slot_id=?").get(id)
      )
        fail("This interval is reserved.");
      db.prepare("DELETE FROM slots WHERE id=?").run(id);
    },
    create(data) {
      return transaction(() => {
        if (
          data.kind === "session" &&
          (!data.slotId || !this.available().some((s) => s.id === data.slotId))
        )
          fail(
            "This time is no longer available. Please choose another interval.",
          );
        const id = randomUUID();
        db.prepare(
          "INSERT INTO requests(id,kind,name,idea,placement,size,design,method,contact,created) VALUES(?,?,?,?,?,?,?,?,?,?)",
        ).run(
          id,
          data.kind,
          data.name,
          data.idea,
          data.placement,
          data.size,
          data.design,
          data.method,
          data.contact,
          new Date().toISOString(),
        );
        if (data.kind === "session")
          db.prepare("INSERT INTO reservations VALUES(?,?)").run(
            data.slotId,
            id,
          );
        enqueue("booking", id);
        return id;
      });
    },
    update(id, data) {
      return transaction(() => {
        const request = db.prepare("SELECT * FROM requests WHERE id=?").get(id);
        if (!request) fail("Request not found.");
        if (
          data.expectedRevision !== undefined &&
          request.revision !== data.expectedRevision
        )
          fail("This booking has changed. Open its latest card and try again.");
        if (
          data.status !== undefined &&
          request.status !== data.status &&
          ["cancelled", "completed"].includes(request.status)
        )
          fail("This request is already closed.");
        const beforeSlots = db
          .prepare("SELECT slot_id FROM reservations WHERE request_id=?")
          .all(id)
          .map((s) => s.slot_id);
        if (data.status !== undefined) {
          if (
            !["pending", "confirmed", "cancelled", "completed"].includes(
              data.status,
            )
          )
            fail("Invalid status.");
          if (request.kind === "consultation" && data.status === "confirmed")
            fail("Consultations do not reserve time.");
          if (
            request.kind === "session" &&
            ["pending", "confirmed"].includes(data.status) &&
            !db
              .prepare("SELECT slot_id FROM reservations WHERE request_id=?")
              .get(id)
          )
            fail("Choose intervals before reopening this booking.");
          db.prepare("UPDATE requests SET status=? WHERE id=?").run(
            data.status,
            id,
          );
          if (data.status === "cancelled")
            db.prepare("DELETE FROM reservations WHERE request_id=?").run(id);
        }
        if (data.notes !== undefined)
          db.prepare("UPDATE requests SET notes=? WHERE id=?").run(
            String(data.notes).slice(0, 4000),
            id,
          );
        if (data.slotIds !== undefined) {
          if (
            request.kind !== "session" ||
            !Array.isArray(data.slotIds) ||
            !data.slotIds.length ||
            data.slotIds.length > 20 ||
            !["pending", "confirmed"].includes(request.status) ||
            !["pending", "confirmed"].includes(data.status ?? request.status)
          )
            fail("Choose intervals for an active session.");
          const ids = [...new Set(data.slotIds)];
          for (const slotId of ids) {
            const slot = db
              .prepare("SELECT * FROM slots WHERE id=?")
              .get(slotId);
            if (!slot || Date.parse(slot.start) <= Date.now())
              fail("Choose future intervals.");
            const owner = db
              .prepare("SELECT request_id FROM reservations WHERE slot_id=?")
              .get(slotId);
            if (owner && owner.request_id !== id)
              fail("One of these intervals has just been reserved.");
          }
          db.prepare("DELETE FROM reservations WHERE request_id=?").run(id);
          for (const slotId of ids)
            db.prepare("INSERT INTO reservations VALUES(?,?)").run(slotId, id);
        }
        db.prepare("UPDATE requests SET revision=revision+1 WHERE id=?").run(
          id,
        );
        db.prepare(
          "INSERT INTO booking_audit(request_id,created,details) VALUES(?,?,?)",
        ).run(
          id,
          new Date().toISOString(),
          JSON.stringify({
            before: { status: request.status, slotIds: beforeSlots },
            after: data,
          }),
        );
        enqueue("booking", id, {}, request.revision + 1);
      });
    },
  };
}
