import "../demo/assert-local.mjs";
import { createDemoVerification } from "../demo/verification.mjs";
import http from "node:http";
import { startRetention } from "./retention.mjs";
import { createBackups } from "./backups.mjs";
import { createTurnstile } from "./turnstile.mjs";
import { activeSession, IDLE_TIMEOUT, sessionRemaining } from "./session.mjs";
import { createTrafficGuard } from "./traffic.mjs";
import { clientIp } from "./client-ip.mjs";
import { mkdirSync } from "node:fs";
import { createStore } from "./store.mjs";
import { createLiveUpdates } from "./live.mjs";
import { createSecurity, digest, hashPassword } from "./security.mjs";
import { createTelegram, telegramClient } from "./telegram.mjs";
import { startTelegramWithRetry } from "./telegram-start.mjs";

const host = "127.0.0.1",
  port = Number(process.env.API_PORT || 8787);
mkdirSync("server/data", { recursive: true });
const store = createStore(
  process.env.DATABASE_PATH || "server/data/booking.sqlite",
);
const db = store.db;
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 12)
  throw new Error(
    "Set ADMIN_PASSWORD (at least 12 characters) in .env before starting the API.",
  );
const setting = db
  .prepare("SELECT value FROM settings WHERE key=?")
  .get("password");
if (!setting) store.setSetting("password", hashPassword(password));
const security = createSecurity(store);
const turnstile =
  process.env.DEMO_TEST_RUN === "true"
    ? createTurnstile()
    : createDemoVerification();
const live = createLiveUpdates(
  store,
  process.env.STUDIO_TIMEZONE || "America/Detroit",
);
const telegram = process.env.TELEGRAM_BOT_TOKEN
  ? createTelegram({
      store,
      security,
      call: telegramClient(process.env.TELEGRAM_BOT_TOKEN),
      timezone: process.env.STUDIO_TIMEZONE || "America/Detroit",
      adminUrl: process.env.ADMIN_URL || "http://127.0.0.1:5195",
    })
  : null;
const setSessionCookie = (res, token) =>
  res.setHeader(
    "Set-Cookie",
    `studio_session=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=604800${process.env.COOKIE_SECURE === "true" ? "; Secure" : ""}`,
  );
const traffic = createTrafficGuard();
const origins = new Set(
  (
    process.env.ALLOWED_ORIGINS ||
    "http://127.0.0.1:5194,http://localhost:5194,http://127.0.0.1:5195,http://localhost:5195"
  ).split(","),
);
const json = (res, status, data) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
};
async function body(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > 20000)
      throw Object.assign(new Error("Request is too large."), { status: 413 });
  }
  try {
    const parsed = JSON.parse(raw || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error();
    return parsed;
  } catch {
    throw Object.assign(new Error("Invalid JSON object."), { status: 400 });
  }
}
const text = (value, max, required = true) => {
  if (
    typeof value !== "string" ||
    value.trim().length > max ||
    (required && !value.trim())
  )
    throw Object.assign(new Error("Please check the form fields."), {
      status: 400,
    });
  return value.trim();
};
function validateClient(data) {
  if (
    !["session", "consultation"].includes(data.kind) ||
    !["instagram", "whatsapp", "phone"].includes(data.method) ||
    !["custom", "own", "unsure"].includes(data.design)
  )
    throw Object.assign(new Error("Please check the form choices."), {
      status: 400,
    });
  for (const [key, max] of Object.entries({
    name: 100,
    idea: 3000,
    contact: 200,
    placement: 200,
    size: 100,
  }))
    data[key] = text(
      data[key],
      max,
      !["placement", "size"].includes(key) || data.kind === "session",
    );
  if (
    data.method === "instagram"
      ? !/^@[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?$/.test(
          data.contact,
        ) || data.contact.includes("..")
      : !/^\+?[\d ()-]{7,30}$/.test(data.contact) ||
        data.contact.replace(/\D/g, "").length < 7
  )
    throw Object.assign(
      new Error(
        "Enter a valid Instagram @username or a phone number with country code.",
      ),
      { status: 400 },
    );
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname;
    const ip = clientIp(req);
    const limit = traffic(path, ip);
    const method = req.method;
    if (!path.startsWith("/api/"))
      return json(res, 404, { error: "Not found." });
    if (
      !["GET", "HEAD"].includes(method) &&
      (!origins.has(req.headers.origin) ||
        req.headers["content-type"]?.split(";")[0] !== "application/json")
    )
      return json(res, 403, {
        error: "Request origin or content type rejected.",
      });
    if (method === "GET" && path === "/api/verification")
      return json(res, 200, turnstile.config());
    if (method === "GET" && path === "/api/events")
      return live.subscribe(req, res);
    if (method === "GET" && path === "/api/availability")
      return json(res, 200, {
        slots: store.available(),
        timezone: process.env.STUDIO_TIMEZONE || "America/Detroit",
      });
    if (method === "POST" && path === "/api/requests") {
      limit("booking:" + ip, 20);
      const data = await body(req);
      validateClient(data);
      await turnstile.verify(data.verificationToken);
      return json(res, 201, { id: store.create(data) });
    }
    if (method === "POST" && path === "/api/admin/login") {
      limit("login:" + ip, 10);
      const data = await body(req);
      const valid = await security.verify(data.password);
      if (!valid || data.username !== (process.env.ADMIN_USERNAME || "demo"))
        return json(res, 401, { error: "Incorrect username or password." });
      const context = {
        agent: String(req.headers["user-agent"] || "").slice(0, 500),
        ip: ip,
      };
      if (security.enabled()) {
        if (data.recoveryCode) {
          if (!security.consumeRecovery(data.recoveryCode))
            return json(res, 401, {
              error: "Invalid or already used recovery code.",
            });
          store.enqueue("security", null, {
            text: "A recovery code was used to sign in. If this was not you, sign out all browsers using /security.",
          });
        } else
          return json(res, 202, {
            pending: true,
            ...security.challenge("login", context),
          });
      }
      setSessionCookie(res, security.session(context));
      return json(res, 200, { ok: true });
    }
    if (method === "POST" && path === "/api/admin/login/claim") {
      limit("claim:" + ip, 200);
      const data = await body(req);
      const result = security.claimLogin(
        data.challengeId,
        data.challengeSecret,
      );
      if (result.token) setSessionCookie(res, result.token);
      return json(res, 200, { status: result.status });
    }
    if (method === "POST" && path === "/api/admin/login/cancel") {
      const data = await body(req);
      const approval = security.getChallenge(
        data.challengeId,
        data.challengeSecret,
        "login",
      );
      db.prepare(
        "UPDATE approvals SET status='denied' WHERE id=? AND status IN ('pending','approved')",
      ).run(approval.id);
      return json(res, 200, { ok: true });
    }
    const token = req.headers.cookie?.match(
      /(?:^|;\s*)studio_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const session = token && activeSession(db, digest(token));
    if (!session) return json(res, 401, { error: "Please sign in." });
    res.setHeader("X-Session-Remaining-Ms", String(sessionRemaining(session)));
    if (method === "GET" && path === "/api/admin/events")
      return live.subscribe(req, res, session.id);
    if (method === "POST" && path === "/api/admin/activity") {
      const seen = new Date().toISOString();
      db.prepare("UPDATE sessions SET seen=?,ip=? WHERE id=?").run(
        seen,
        ip,
        session.id,
      );
      res.setHeader(
        "X-Session-Remaining-Ms",
        String(sessionRemaining({ ...session, seen })),
      );
      return json(res, 200, { ok: true });
    }
    if (method === "GET" && path === "/api/admin")
      return json(res, 200, {
        ...store.overview(),
        timezone: process.env.STUDIO_TIMEZONE || "America/Detroit",
        telegram: telegram?.status() || {
          configured: false,
          connected: false,
          paired: security.enabled(),
        },
      });
    if (method === "POST" && path === "/api/admin/logout") {
      db.prepare("DELETE FROM sessions WHERE id=?").run(session.id);
      res.setHeader(
        "Set-Cookie",
        "studio_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0",
      );
      return json(res, 200, { ok: true });
    }
    if (method === "GET" && path === "/api/admin/devices")
      return json(
        res,
        200,
        db
          .prepare(
            "SELECT id,name,agent,ip,created,seen FROM sessions WHERE expires>? AND seen>? ORDER BY seen DESC",
          )
          .all(Date.now(), new Date(Date.now() - IDLE_TIMEOUT).toISOString())
          .map((s) => ({ ...s, current: s.id === session.id })),
      );
    if (method === "GET" && path === "/api/admin/security")
      return json(res, 200, {
        telegram: telegram?.status() || {
          configured: false,
          connected: false,
          paired: security.enabled(),
        },
        recoveryCodesRemaining: db
          .prepare("SELECT COUNT(*) AS count FROM recovery_codes")
          .get().count,
      });
    if (method === "POST" && path === "/api/admin/security/pair") {
      if (!telegram)
        return json(res, 503, {
          error: "Set the Telegram bot token and restart the API first.",
        });
      limit("password:" + ip, 15);
      const data = await body(req);
      if (!(await security.verify(data.password)))
        return json(res, 403, { error: "Incorrect current password." });
      return json(res, 200, telegram.pairing());
    }
    if (method === "POST" && path === "/api/admin/security/start") {
      limit("security:" + ip, 15);
      const data = await body(req);
      if (!security.enabled())
        return json(res, 409, { error: "Pair Telegram first." });
      if (!(await security.verify(data.password)))
        return json(res, 403, { error: "Incorrect current password." });
      if (!["password", "recovery"].includes(data.kind))
        return json(res, 400, { error: "Invalid operation." });
      return json(
        res,
        202,
        security.challenge(data.kind, {
          sessionId: session.id,
          agent: session.agent,
          ip: ip,
        }),
      );
    }
    if (method === "POST" && path === "/api/admin/security/approval") {
      const data = await body(req);
      if (!["password", "recovery"].includes(data.kind))
        return json(res, 400, { error: "Invalid operation." });
      const approval = security.getChallenge(
        data.challengeId,
        data.challengeSecret,
        data.kind,
      );
      if (approval.context.sessionId !== session.id)
        return json(res, 403, {
          error: "This approval belongs to a different browser session.",
        });
      return json(res, 200, { status: approval.status });
    }
    if (method === "POST" && path === "/api/admin/security/password") {
      const data = await body(req);
      security.changePassword(
        data.challengeId,
        data.challengeSecret,
        session.id,
        data.password,
      );
      res.setHeader(
        "Set-Cookie",
        "studio_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0",
      );
      return json(res, 200, { ok: true });
    }
    if (method === "POST" && path === "/api/admin/security/recovery") {
      const data = await body(req);
      const codes = store.transaction(() => {
        const approval = security.getChallenge(
          data.challengeId,
          data.challengeSecret,
          "recovery",
        );
        if (
          approval.context.sessionId !== session.id ||
          approval.status !== "approved"
        )
          throw Object.assign(
            new Error("Approve this operation in Telegram first."),
            { status: 403 },
          );
        db.prepare("UPDATE approvals SET status='used' WHERE id=?").run(
          approval.id,
        );
        return security.recoveryCodes(true);
      });
      return json(res, 200, { codes });
    }
    if (method === "DELETE" && path === "/api/admin/devices") {
      db.exec("DELETE FROM sessions; DELETE FROM approvals;");
      return json(res, 200, { ok: true });
    }
    if (path.startsWith("/api/admin/devices/")) {
      const id = path.split("/").at(-1);
      if (method === "DELETE")
        db.prepare("DELETE FROM sessions WHERE id=?").run(id);
      else if (method === "PATCH") {
        const data = await body(req);
        db.prepare("UPDATE sessions SET name=? WHERE id=?").run(
          text(data.name, 100),
          id,
        );
      } else return json(res, 405, { error: "Method not allowed." });
      return json(res, 200, { ok: true });
    }
    if (path === "/api/admin/slots" && method === "POST") {
      const data = await body(req);
      const id = store.saveSlot(data.id, data.start, data.end);
      return json(res, 201, { id });
    }
    if (path.startsWith("/api/admin/slots/") && method === "DELETE") {
      store.deleteSlot(path.split("/").at(-1));
      return json(res, 200, { ok: true });
    }
    if (method === "POST" && path === "/api/admin/manual/preview") {
      return json(res, 200, store.previewManual(await body(req)));
    }
    if (method === "POST" && path === "/api/admin/manual") {
      const data = await body(req);
      data.kind = "session";
      validateClient(data);
      if (!["pending", "confirmed"].includes(data.status))
        return json(res, 400, { error: "Choose a valid booking status." });
      data.notes = text(data.notes || "", 4000, false);
      return json(res, 201, store.createManual(data));
    }
    const intervalRoute = path.match(
      /^\/api\/admin\/requests\/([^/]+)\/intervals(\/preview)?$/,
    );
    if (intervalRoute && method === "POST") {
      const data = await body(req);
      return json(
        res,
        200,
        intervalRoute[2]
          ? store.previewIntervals(intervalRoute[1], data)
          : store.editIntervals(intervalRoute[1], data),
      );
    }
    if (path.startsWith("/api/admin/requests/") && method === "PATCH") {
      store.update(path.split("/").at(-1), await body(req));
      return json(res, 200, { ok: true });
    }
    json(res, 404, { error: "Not found." });
  } catch (error) {
    if (!error.status) console.error(error);
    if (error.status === 429 || error.status === 503)
      res.setHeader("Retry-After", String(error.retryAfter || 5));
    json(res, error.status || 500, {
      error: error.status ? error.message : "Server error. Please try again.",
    });
  }
});
startRetention(db);
createBackups(db, process.env.BACKUP_DIR).start();
server.headersTimeout = 10000;
server.requestTimeout = 15000;
server.keepAliveTimeout = 5000;
server.maxHeadersCount = 64;
server.maxConnections = 200;
server.listen(port, host, () =>
  console.log(`Booking API: http://${host}:${server.address().port}`),
);
if (telegram) void startTelegramWithRetry(telegram);
