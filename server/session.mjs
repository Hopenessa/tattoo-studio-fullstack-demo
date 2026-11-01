export const IDLE_TIMEOUT = 30 * 60 * 1000;
export function sessionRemaining(session, now = Date.now()) {
  return Math.max(
    0,
    Math.min(session.expires, Date.parse(session.seen) + IDLE_TIMEOUT) - now,
  );
}
export function activeSession(db, id, now = Date.now()) {
  return db
    .prepare("SELECT * FROM sessions WHERE id=? AND expires>? AND seen>?")
    .get(id, now, new Date(now - IDLE_TIMEOUT).toISOString());
}
