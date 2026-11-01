import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
test("demo API refuses startup outside the local demonstration mode", () => {
  const result = spawnSync(process.execPath, ["server/index.mjs"], {
    env: { ...process.env, DEMO_MODE: "false" },
    encoding: "utf8",
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /local demo/);
});
test("demo Node transport rejects external fetch and does not call a real bot", async () => {
  await import("./network-guard.mjs");
  assert.throws(() => fetch("https://example.com/"), /External network/);
  assert.throws(
    () => fetch("https://api.telegram.org/botREAL_TOKEN/getMe"),
    /External network/,
  );
});
test("demo seed and browser verification use explicit fictional fixtures", () => {
  const text = readFileSync("demo/seed.mjs", "utf8");
  assert.match(text, /Alex Example/);
  assert.match(text, /server\/data\/demo\.sqlite/);
  const ui = readFileSync("src/components/Booking/Verification.tsx", "utf8");
  assert.match(ui, /not a real CAPTCHA/);
  assert.ok(!ui.includes("challenges.cloudflare.com"));
});
