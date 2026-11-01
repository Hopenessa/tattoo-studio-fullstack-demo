import test from "node:test";
import assert from "node:assert/strict";
import { rememberSession, sessionExpired } from "../admin/sessionExpiry.ts";
import { sessionRemaining, IDLE_TIMEOUT } from "./session.mjs";

test("browser deadline follows server activity and still expires without network responses", () => {
  const start = 100000;
  rememberSession(IDLE_TIMEOUT, start);
  assert.equal(sessionExpired(start + IDLE_TIMEOUT - 1), false);
  assert.equal(sessionExpired(start + IDLE_TIMEOUT), true);
  rememberSession(IDLE_TIMEOUT - 60000, start + 60000);
  assert.equal(sessionExpired(start + IDLE_TIMEOUT), true);
  rememberSession(IDLE_TIMEOUT, start + 60000);
  assert.equal(sessionExpired(start + IDLE_TIMEOUT), false);
  rememberSession(0, start + IDLE_TIMEOUT);
  assert.equal(sessionExpired(start + IDLE_TIMEOUT), true);
});

test("reported time remaining respects both idle and absolute session expiry", () => {
  const start = Date.now();
  const session = {
    seen: new Date(start).toISOString(),
    expires: start + 7 * 86400000,
  };
  assert.equal(sessionRemaining(session, start), IDLE_TIMEOUT);
  assert.equal(sessionRemaining(session, start + 60000), IDLE_TIMEOUT - 60000);
  assert.equal(sessionRemaining(session, start + IDLE_TIMEOUT), 0);
  assert.equal(
    sessionRemaining({ ...session, expires: start + 1000 }, start),
    1000,
  );
});
