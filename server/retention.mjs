const DAY = 86400000;

export function initializeRetention(db, now = new Date()) {
  db.exec("PRAGMA secure_delete=ON");
  if (
    !db
      .prepare("PRAGMA table_info(requests)")
      .all()
      .some((c) => c.name === "closed_at")
  )
    db.exec("ALTER TABLE requests ADD COLUMN closed_at TEXT");
  db.prepare(
    "UPDATE requests SET closed_at=? WHERE status IN ('completed','cancelled') AND closed_at IS NULL",
  ).run(now.toISOString());
  db.exec(`CREATE TRIGGER IF NOT EXISTS requests_retention_closed
    AFTER UPDATE OF status ON requests
    WHEN NEW.status IN ('completed','cancelled') AND OLD.status NOT IN ('completed','cancelled')
    BEGIN UPDATE requests SET closed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id; END;
    CREATE TRIGGER IF NOT EXISTS requests_retention_insert
    AFTER INSERT ON requests WHEN NEW.status IN ('completed','cancelled') AND NEW.closed_at IS NULL
    BEGIN UPDATE requests SET closed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id; END;`);
}

function anniversary(value) {
  const date = new Date(value);
  const month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return date.getTime();
}

export function retentionCandidates(db, now = new Date()) {
  return db
    .prepare(
      `SELECT id,kind,status,closed_at FROM requests r
    WHERE status IN ('completed','cancelled') AND closed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM reservations b JOIN slots s ON s.id=b.slot_id
      WHERE b.request_id=r.id AND julianday(s.end)>julianday(?))`,
    )
    .all(now.toISOString())
    .filter((r) => {
      const closed = Date.parse(r.closed_at);
      if (!Number.isFinite(closed)) return false;
      const deadline =
        r.kind === "session" && r.status === "completed"
          ? anniversary(r.closed_at)
          : closed + 90 * DAY;
      return deadline <= now.getTime();
    });
}

export function purgeExpiredClients(db, now = new Date()) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const rows = retentionCandidates(db, now);
    const hasWizards = !!db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='telegram_wizards'",
      )
      .get();
    for (const { id } of rows) {
      for (const table of [
        "booking_audit",
        "telegram_outbox",
        "telegram_cards",
        ...(hasWizards ? ["telegram_wizards"] : []),
      ])
        db.prepare(`DELETE FROM ${table} WHERE request_id=?`).run(id);
      db.prepare(
        "DELETE FROM telegram_actions WHERE json_valid(payload) AND json_extract(payload,'$.requestId')=?",
      ).run(id);
      db.prepare("DELETE FROM reservations WHERE request_id=?").run(id);
      db.prepare("DELETE FROM requests WHERE id=?").run(id);
    }
    db.exec("COMMIT");
    return rows.length;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function startRetention(db) {
  const run = () => {
    try {
      const count = purgeExpiredClients(db);
      if (count)
        console.log(
          `Client retention: deleted ${count} expired closed requests.`,
        );
    } catch {
      console.error("Client retention failed; cleanup will retry in one hour.");
    }
  };
  run();
  const timer = setInterval(run, 3600000);
  timer.unref();
  return () => clearInterval(timer);
}
