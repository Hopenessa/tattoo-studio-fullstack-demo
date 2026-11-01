import {
  randomBytes,
  scryptSync,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";

export const digest = (s) => createHash("sha256").update(s).digest("hex");
const fail = (message, status = 403) => {
  throw Object.assign(new Error(message), { status });
};
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export function createSecurity(store) {
  const { db } = store;
  const enabled = () => Boolean(store.getSetting("telegram_owner"));
  let verifying = 0;
  async function verify(password) {
    if (verifying >= 2)
      fail("The server is busy. Please try again shortly.", 503);
    verifying++;
    const stored = store.getSetting("password");
    const [salt, hash] = stored.split(":");
    try {
      const derived = await new Promise((resolve, reject) =>
        scrypt(String(password || "").slice(0, 1000), salt, 64, (error, key) =>
          error ? reject(error) : resolve(key),
        ),
      );
      return (
        stored === store.getSetting("password") &&
        timingSafeEqual(derived, Buffer.from(hash, "hex"))
      );
    } finally {
      verifying--;
    }
  }
  function session(context) {
    const token = randomBytes(32).toString("hex"),
      now = new Date().toISOString();
    db.prepare("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)").run(
      digest(token),
      "New browser",
      context.agent,
      context.ip,
      now,
      now,
      Date.now() + 7 * 86400000,
    );
    return token;
  }
  function challenge(kind, context) {
    const id = randomBytes(16).toString("hex"),
      secret = randomBytes(32).toString("hex"),
      expires = Date.now() + 5 * 60000;
    db.prepare(
      "INSERT INTO approvals(id,secret_hash,kind,context,expires) VALUES(?,?,?,?,?)",
    ).run(id, digest(secret), kind, JSON.stringify(context), expires);
    store.enqueue("approval", null, { id });
    return {
      challengeId: id,
      challengeSecret: secret,
      code: id.slice(0, 6).toUpperCase(),
      expires,
    };
  }
  function getChallenge(id, secret, kind) {
    if (
      typeof id !== "string" ||
      typeof secret !== "string" ||
      secret.length > 100
    )
      fail("Invalid approval request.");
    const row = db
      .prepare(
        "SELECT * FROM approvals WHERE id=? AND secret_hash=? AND kind=?",
      )
      .get(id, digest(secret), kind);
    if (!row || row.expires < Date.now())
      fail("This approval request has expired. Please start again.", 410);
    return { ...row, context: JSON.parse(row.context) };
  }
  function consumeRecovery(code) {
    if (typeof code !== "string" || code.length > 100) return false;
    return (
      db
        .prepare("DELETE FROM recovery_codes WHERE hash=?")
        .run(digest(code.trim())).changes === 1
    );
  }
  function recoveryCodes(inTransaction = false) {
    const generate = () => {
      db.exec("DELETE FROM recovery_codes");
      const codes = Array.from({ length: 10 }, () =>
        randomBytes(12).toString("hex"),
      );
      for (const code of codes)
        db.prepare("INSERT INTO recovery_codes VALUES(?)").run(digest(code));
      return codes;
    };
    return inTransaction ? generate() : store.transaction(generate);
  }
  return {
    enabled,
    verify,
    session,
    challenge,
    getChallenge,
    consumeRecovery,
    recoveryCodes,
    approve(id, allowed) {
      const row = db.prepare("SELECT * FROM approvals WHERE id=?").get(id);
      if (!row || row.expires < Date.now() || row.status !== "pending")
        fail("This request has expired or was already processed.");
      db.prepare("UPDATE approvals SET status=? WHERE id=?").run(
        allowed ? "approved" : "denied",
        id,
      );
    },
    claimLogin(id, secret) {
      return store.transaction(() => {
        const row = getChallenge(id, secret, "login");
        if (row.status === "pending" || row.status === "denied")
          return { status: row.status };
        if (row.status !== "approved") fail("This request was already used.");
        db.prepare("UPDATE approvals SET status='used' WHERE id=?").run(id);
        return { status: "approved", token: session(row.context) };
      });
    },
    changePassword(id, secret, sessionId, password) {
      return store.transaction(() => {
        const row = getChallenge(id, secret, "password");
        if (row.status !== "approved" || row.context.sessionId !== sessionId)
          fail("Approve this password change in Telegram first.");
        if (
          typeof password !== "string" ||
          password.length < 12 ||
          password.length > 256
        )
          fail("Use a new password between 12 and 256 characters.", 400);
        store.setSetting("password", hashPassword(password));
        db.exec("DELETE FROM sessions; DELETE FROM approvals;");
        store.enqueue("security", null, {
          text: "The admin password has been changed. All browser sessions have been signed out.",
        });
      });
    },
  };
}
