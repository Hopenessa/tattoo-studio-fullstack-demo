import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

test("HTTP: private endpoints, origin checks, reservation race, logout and persisted data", async () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-booking-"));
  const mockVerification = `
    const original = globalThis.fetch;
    const used = new Set();
    globalThis.fetch = (url, options) => {
      if (url !== "https://challenges.cloudflare.com/turnstile/v0/siteverify") return original(url, options);
      const token = options.body.get("response");
      const success = token.startsWith("test-") && !used.has(token);
      used.add(token);
      return Promise.resolve(Response.json({ success, action: "booking", hostname: "127.0.0.1" }));
    };
  `;
  const child = spawn(
    process.execPath,
    [
      "--import",
      "data:text/javascript;base64," +
        Buffer.from(mockVerification).toString("base64"),
      "server/index.mjs",
    ],
    {
      env: {
        ...process.env,
        API_PORT: "0",
        DATABASE_PATH: join(dir, "test.sqlite"),
        BACKUP_DIR: join(dir, "backups"),
        ADMIN_USERNAME: "test",
        ADMIN_PASSWORD: "test-password-only-123",
        TELEGRAM_BOT_TOKEN: "",
        TURNSTILE_SITE_KEY: "test-site-key",
        TURNSTILE_SECRET_KEY: "test-secret-key",
        TURNSTILE_HOSTNAMES: "127.0.0.1",
        ALLOWED_ORIGINS: "http://127.0.0.1:5184",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  try {
    const base = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("API did not start")),
        10000,
      );
      child.stdout.on("data", (data) => {
        const match = String(data).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) {
          clearTimeout(timer);
          resolve(match[0]);
        }
      });
      child.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("API exited before startup"));
      });
    });
    let tokenNumber = 0;
    const call = (
      path,
      method = "GET",
      data,
      cookie,
      origin = "http://127.0.0.1:5184",
    ) =>
      fetch(base + "/api" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body:
          data === undefined
            ? undefined
            : JSON.stringify(
                path === "/requests"
                  ? { verificationToken: "test-" + tokenNumber++, ...data }
                  : data,
              ),
      });
    assert.equal((await call("/admin")).status, 401);
    assert.equal(
      (
        await call("/admin/login", "POST", {
          username: "test",
          password: "wrong",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await call(
          "/admin/login",
          "POST",
          { username: "test", password: "test-password-only-123" },
          null,
          "http://evil.example",
        )
      ).status,
      403,
    );
    const login = await call("/admin/login", "POST", {
      username: "test",
      password: "test-password-only-123",
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    assert.match(login.headers.get("set-cookie"), /HttpOnly/);
    const sessionInfo = await call("/admin", "GET", undefined, cookie);
    const remaining = Number(sessionInfo.headers.get("X-Session-Remaining-Ms"));
    assert.ok(remaining > 0 && remaining <= 30 * 60000);
    const start = new Date(Date.now() + 86400000).toISOString(),
      end = new Date(Date.now() + 90000000).toISOString();
    const slot = await (
      await call("/admin/slots", "POST", { start, end }, cookie)
    ).json();
    const request = {
      kind: "session",
      slotId: slot.id,
      name: "Test client",
      idea: "Flowers",
      placement: "Arm",
      size: "10 cm",
      design: "custom",
      method: "instagram",
      contact: "@example",
    };
    assert.equal(
      (await call("/requests", "POST", { ...request, verificationToken: "" }))
        .status,
      400,
    );
    assert.equal(
      (
        await call("/requests", "POST", {
          ...request,
          verificationToken: "invalid",
        })
      ).status,
      400,
    );
    assert.equal((await (await call("/availability")).json()).slots.length, 1);
    const results = await Promise.all([
      call("/requests", "POST", request),
      call("/requests", "POST", request),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(
      (
        await call("/requests", "POST", {
          ...request,
          kind: "consultation",
          method: "telegram",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call("/requests", "POST", {
          ...request,
          kind: "consultation",
          contact: "@bad..name",
        })
      ).status,
      400,
    );
    const availability = await (await call("/availability")).json();
    assert.equal(availability.slots.length, 0);
    const overview = await (
      await call("/admin", "GET", undefined, cookie)
    ).json();
    assert.equal(overview.requests.length, 1);
    assert.equal(
      (
        await call(
          "/admin/requests/" + overview.requests[0].id,
          "PATCH",
          { status: "confirmed" },
          cookie,
        )
      ).status,
      200,
    );
    const devices = await (
      await call("/admin/devices", "GET", undefined, cookie)
    ).json();
    assert.equal(devices.length, 1);
    assert.equal(devices[0].current, true);
    assert.equal((await call("/admin/logout", "POST", {}, cookie)).status, 200);
    assert.equal((await call("/admin", "GET", undefined, cookie)).status, 401);
    const { createStore } = await import("./store.mjs");
    const persisted = createStore(join(dir, "test.sqlite"));
    try {
      assert.equal(persisted.overview().requests[0].status, "confirmed");
      persisted.setSetting("telegram_owner", "12345");
      const pending = await call("/admin/login", "POST", {
        username: "test",
        password: "test-password-only-123",
      });
      assert.equal(pending.status, 202);
      assert.equal(pending.headers.get("set-cookie"), null);
      const challenge = await pending.json();
      assert.equal(
        (await (await call("/admin/login/claim", "POST", challenge)).json())
          .status,
        "pending",
      );
      persisted.db
        .prepare("UPDATE approvals SET status='approved' WHERE id=?")
        .run(challenge.challengeId);
      const claimed = await call("/admin/login/claim", "POST", challenge);
      assert.equal(claimed.status, 200);
      const approvedCookie = claimed.headers.get("set-cookie").split(";")[0];
      assert.equal(
        (await call("/admin/login/claim", "POST", challenge)).status,
        403,
      );
      const recovery = await (
        await call(
          "/admin/security/start",
          "POST",
          { kind: "recovery", password: "test-password-only-123" },
          approvedCookie,
        )
      ).json();
      assert.equal(
        (
          await call(
            "/admin/security/recovery",
            "POST",
            recovery,
            approvedCookie,
          )
        ).status,
        403,
      );
      persisted.db
        .prepare("UPDATE approvals SET status='approved' WHERE id=?")
        .run(recovery.challengeId);
      const recovered = await call(
        "/admin/security/recovery",
        "POST",
        recovery,
        approvedCookie,
      );
      assert.equal(recovered.status, 200);
      const { codes } = await recovered.json();
      assert.equal(codes.length, 10);
      assert.equal(
        (
          await call(
            "/admin/security/recovery",
            "POST",
            recovery,
            approvedCookie,
          )
        ).status,
        403,
      );
      const change = await (
        await call(
          "/admin/security/start",
          "POST",
          { kind: "password", password: "test-password-only-123" },
          approvedCookie,
        )
      ).json();
      persisted.db
        .prepare("UPDATE approvals SET status='approved' WHERE id=?")
        .run(change.challengeId);
      assert.equal(
        (
          await call(
            "/admin/security/password",
            "POST",
            { ...change, password: "new-test-password-123" },
            approvedCookie,
          )
        ).status,
        200,
      );
      assert.equal(
        (await call("/admin", "GET", undefined, approvedCookie)).status,
        401,
      );
      const backupLogin = await call("/admin/login", "POST", {
        username: "test",
        password: "new-test-password-123",
        recoveryCode: codes[0],
      });
      assert.equal(backupLogin.status, 200);
      const manualCookie = backupLogin.headers.get("set-cookie").split(";")[0];
      const freeStart = new Date(Date.now() + 3 * 86400000).toISOString(),
        freeEnd = new Date(
          Date.now() + 3 * 86400000 + 4 * 3600000,
        ).toISOString();
      const freeSlot = await (
        await call(
          "/admin/slots",
          "POST",
          { start: freeStart, end: freeEnd },
          manualCookie,
        )
      ).json();
      const manual = {
        ...request,
        slotIds: [],
        intervals: [
          {
            start: new Date(Date.parse(freeStart) + 3600000).toISOString(),
            end: new Date(Date.parse(freeStart) + 2 * 3600000).toISOString(),
          },
        ],
        status: "confirmed",
        notes: "Manual test",
      };
      assert.equal(
        (await call("/admin/manual/preview", "POST", manual)).status,
        401,
      );
      const preview = await (
        await call("/admin/manual/preview", "POST", manual, manualCookie)
      ).json();
      assert.equal(preview.removedSlots[0].id, freeSlot.id);
      const created = await call(
        "/admin/manual",
        "POST",
        { ...manual, signature: preview.signature },
        manualCookie,
      );
      assert.equal(created.status, 201);
      const result = await created.json();
      assert.equal(result.removedSlots.length, 1);
      const resized = {
        slotIds: [],
        intervals: [{ start: freeStart, end: freeEnd }],
      };
      const resizePreviewResponse = await call(
        `/admin/requests/${result.id}/intervals/preview`,
        "POST",
        resized,
        manualCookie,
      );
      assert.equal(resizePreviewResponse.status, 200);
      const resizePreview = await resizePreviewResponse.json();
      assert.equal(
        (
          await call(
            `/admin/requests/${result.id}/intervals`,
            "POST",
            { ...resized, signature: resizePreview.signature },
            manualCookie,
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await call(
            `/admin/requests/${result.id}/intervals`,
            "POST",
            { ...resized, signature: resizePreview.signature },
            manualCookie,
          )
        ).status,
        409,
      );
      assert.equal(
        (
          await call(
            "/admin/manual",
            "POST",
            { ...manual, signature: preview.signature },
            manualCookie,
          )
        ).status,
        409,
      );
      assert.equal(
        (
          await call("/admin/login", "POST", {
            username: "test",
            password: "new-test-password-123",
            recoveryCode: codes[0],
          })
        ).status,
        401,
      );
      const verifiedConsultation = {
        ...request,
        kind: "consultation",
        verificationToken: "test-single-use",
      };
      assert.equal(
        (await call("/requests", "POST", verifiedConsultation)).status,
        201,
      );
      assert.equal(
        (await call("/requests", "POST", verifiedConsultation)).status,
        400,
      );
      assert.equal(
        (await call("/admin/activity", "POST", {}, manualCookie)).status,
        200,
      );
      const beforeRead = persisted.db
        .prepare("SELECT seen FROM sessions ORDER BY seen DESC LIMIT 1")
        .get().seen;
      assert.equal(
        (await call("/admin", "GET", undefined, manualCookie)).status,
        200,
      );
      assert.equal(
        persisted.db
          .prepare("SELECT seen FROM sessions ORDER BY seen DESC LIMIT 1")
          .get().seen,
        beforeRead,
      );
      persisted.db
        .prepare("UPDATE sessions SET seen=?")
        .run(new Date(Date.now() - 30 * 60000 - 1000).toISOString());
      assert.equal(
        (await call("/admin/activity", "POST", {}, manualCookie)).status,
        401,
      );
      assert.equal(
        (await call("/admin", "GET", undefined, manualCookie)).status,
        401,
      );
    } finally {
      persisted.db.close();
    }
  } finally {
    const stopped = once(child, "exit");
    child.kill();
    await stopped;
    rmSync(dir, { recursive: true, force: true });
  }
});
