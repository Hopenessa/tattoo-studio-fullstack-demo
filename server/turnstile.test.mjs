import test from "node:test";
import assert from "node:assert/strict";
import { createTurnstile } from "./turnstile.mjs";

const config = {
  secret: "private-test-secret",
  sitekey: "public-key",
  hostnames: "studio.example",
};
test("verification checks action and hostname and never exposes the secret", async () => {
  let calls = 0;
  const verifier = createTurnstile({
    ...config,
    call: async (url, options) => {
      calls++;
      assert.equal(
        url,
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      );
      assert.equal(options.body.get("secret"), config.secret);
      assert.equal(options.body.get("response"), "token");
      return Response.json({
        success: true,
        action: "booking",
        hostname: "studio.example",
      });
    },
  });
  assert.deepEqual(verifier.config(), { sitekey: "public-key" });
  await verifier.verify("token");
  for (const token of [null, "", {}, "x".repeat(2049)])
    await assert.rejects(verifier.verify(token), { status: 400 });
  assert.equal(calls, 1);
  for (const result of [
    { success: false },
    { success: true, hostname: "studio.example", action: "other" },
    { success: true, hostname: "attacker.example", action: "booking" },
  ]) {
    const v = createTurnstile({
      ...config,
      call: async () => Response.json(result),
    });
    await assert.rejects(v.verify("token"), { status: 400 });
  }
});

test("missing configuration, provider failures and production test keys fail closed", async () => {
  const missing = createTurnstile({ secret: "", sitekey: "", hostnames: "" });
  assert.throws(() => missing.config(), { status: 503 });
  await assert.rejects(missing.verify("token"), { status: 503 });
  const dummy = createTurnstile({
    ...config,
    production: true,
    sitekey: "1x00000000000000000000AA",
  });
  assert.throws(() => dummy.config(), { status: 503 });
  for (const call of [
    async () => {
      throw new Error("network private details");
    },
    async () => new Response("error", { status: 500 }),
    async () => new Response("not json"),
  ]) {
    await assert.rejects(createTurnstile({ ...config, call }).verify("token"), {
      status: 503,
      message:
        "Verification is temporarily unavailable. Please try again shortly.",
    });
  }
});

test("provider requests are bounded without queuing excess work", async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const v = createTurnstile({
    ...config,
    call: async () => {
      await gate;
      return Response.json({
        success: true,
        hostname: "studio.example",
        action: "booking",
      });
    },
  });
  const pending = Array.from({ length: 8 }, () => v.verify("token"));
  await assert.rejects(v.verify("token"), { status: 503 });
  release();
  await Promise.all(pending);
  await v.verify("token");
});
