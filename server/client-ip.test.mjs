import test from "node:test";
import assert from "node:assert/strict";
import { clientIp } from "./client-ip.mjs";

const request = (peer, value) => ({
  socket: { remoteAddress: peer },
  headers: { "x-real-ip": value, "x-forwarded-for": "203.0.113.99" },
});
test("client address trusts a single valid X-Real-IP only from explicitly trusted loopback", () => {
  assert.equal(
    clientIp(request("127.0.0.1", "203.0.113.2"), true),
    "203.0.113.2",
  );
  assert.equal(
    clientIp(request("::ffff:127.0.0.1", "::ffff:203.0.113.2"), true),
    "203.0.113.2",
  );
  assert.equal(clientIp(request("::1", "2001:db8::1"), true), "2001:db8::1");
  assert.equal(
    clientIp(request("203.0.113.1", "203.0.113.2"), true),
    "203.0.113.1",
  );
  assert.equal(
    clientIp(request("127.0.0.1", "203.0.113.2"), false),
    "127.0.0.1",
  );
  for (const value of [
    undefined,
    "unknown",
    "203.0.113.2, 203.0.113.3",
    ["203.0.113.2"],
    "203.0.113.2:1234",
  ])
    assert.equal(clientIp(request("127.0.0.1", value), true), "127.0.0.1");
});
