import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.mjs";
import { createSecurity, hashPassword, digest } from "./security.mjs";
import { createTelegram } from "./telegram.mjs";

test("monitor heartbeat advances after a successful Telegram poll even without messages", async () => {
  const store = createStore(":memory:");
  let polls = 0;
  const bot = createTelegram({
    store,
    security: createSecurity(store),
    clock: () => 1234567890000,
    logger: { log() {} },
    call: async (method) => {
      if (method === "getMe") return { username: "test_bot" };
      if (method === "getWebhookInfo") return { url: "" };
      if (method === "getUpdates")
        return ++polls === 1 ? [] : new Promise(() => {});
      return {};
    },
  });
  try {
    await bot.start();
    assert.equal(
      store.getSetting("telegram_poll_heartbeat"),
      new Date(1234567890000).toISOString(),
    );
  } finally {
    bot.stop();
    store.db.close();
  }
});

function fixture(paired = true, options = {}) {
  const store = createStore(":memory:");
  store.setSetting("password", hashPassword("test-password-123"));
  if (paired) store.setSetting("telegram_owner", "12345");
  const security = createSecurity(store),
    calls = [];
  let messageId = 0,
    failSend = false;
  const call = async (method, data) => {
    calls.push({ method, data });
    if (method === "getMe") return { username: "test_studio_bot" };
    if (method === "getWebhookInfo") return { url: "" };
    if (method === "getUpdates") return new Promise(() => {});
    if (method === "sendMessage" && failSend)
      throw new Error("Network unavailable");
    return { message_id: ++messageId };
  };
  const bot = createTelegram({
    store,
    security,
    call,
    logger: { log() {} },
    ...options,
  });
  const message = (text, id = 12345) => ({
    message: {
      from: { id, first_name: "Owner" },
      chat: { id, type: "private" },
      text,
    },
  });
  const callback = (data, id = 12345) =>
    bot.handle({
      callback_query: {
        id: "query",
        from: { id },
        message: { message_id: 1, chat: { id, type: "private" } },
        data,
      },
    });
  const sent = () => calls.filter((c) => c.method === "sendMessage");
  const edits = () => calls.filter((c) => c.method === "editMessageText");
  const buttons = (record) => record.data.reply_markup.inline_keyboard.flat();
  const button = (record, label) =>
    buttons(record).find((b) => b.text === label).callback_data;
  const close = () => {
    bot.stop();
    store.db.close();
  };
  return {
    store,
    security,
    bot,
    calls,
    call,
    callback,
    message,
    sent,
    edits,
    buttons,
    button,
    close,
    failSend: (value) => {
      failSend = value;
    },
  };
}
const date = (hour) =>
  new Date(Date.now() + 86400000 + hour * 3600000).toISOString();
const client = {
  name: "Client",
  idea: "Flowers",
  placement: "Arm",
  size: "10 cm",
  design: "custom",
  method: "instagram",
  contact: "@example",
};

test("pending session review is sent once after 24 hours, persists across restarts and retains reserved time", async () => {
  let now = Date.now();
  const f = fixture(true, { clock: () => now });
  try {
    const { id, a } = booking(f);
    const created = Date.parse(
      f.store.overview().requests.find((r) => r.id === id).created,
    );
    f.store.db
      .prepare("UPDATE slots SET start=?,end=? WHERE id=?")
      .run(
        new Date(created + 3 * 86400000).toISOString(),
        new Date(created + 3 * 86400000 + 3600000).toISOString(),
        a,
      );
    const reminders = () =>
      f
        .sent()
        .filter((c) =>
          c.data.text.startsWith("Reminder: this session is still awaiting"),
        );
    now = created + 24 * 3600000 - 1;
    await f.bot.flush();
    assert.equal(reminders().length, 0);
    now++;
    await f.bot.flush();
    assert.equal(reminders().length, 1);
    assert.ok(f.button(reminders()[0], "✓ Confirm"));
    assert.ok(f.button(reminders()[0], "Reschedule / add time"));
    assert.ok(f.button(reminders()[0], "Cancel"));
    assert.equal(
      f.store.available().some((s) => s.id === a),
      false,
    );
    const restarted = createTelegram({
      store: f.store,
      security: f.security,
      call: async () => {
        throw new Error("Unexpected duplicate send");
      },
      clock: () => now,
    });
    now += 3600000;
    await restarted.flush();
    assert.deepEqual(
      {
        ...f.store.db
          .prepare("SELECT attempts,sent FROM telegram_outbox WHERE id=?")
          .get(`pending-review:${id}`),
      },
      { attempts: 0, sent: 1 },
    );
    assert.equal(reminders().length, 1);
    await f.callback(f.button(reminders()[0], "✓ Confirm"));
    assert.equal(
      f.store.overview().requests.find((r) => r.id === id).status,
      "confirmed",
    );
    restarted.stop();
  } finally {
    f.close();
  }
});

test("pending review delivery rechecks statuses and can be scheduled again after stale pending time is moved", async () => {
  const now = Date.now();
  for (const status of ["confirmed", "cancelled", "completed", "past"]) {
    const f = fixture(true, { clock: () => now });
    try {
      const { id, a } = booking(f);
      f.store.db
        .prepare("UPDATE requests SET created=? WHERE id=?")
        .run(new Date(now - 25 * 3600000).toISOString(), id);
      f.bot.scheduleReminders();
      assert.ok(
        f.store.db
          .prepare("SELECT id FROM telegram_outbox WHERE id=?")
          .get(`pending-review:${id}`),
      );
      if (status === "past")
        f.store.db
          .prepare("UPDATE slots SET start=?,end=? WHERE id=?")
          .run(
            new Date(now - 7200000).toISOString(),
            new Date(now - 3600000).toISOString(),
            a,
          );
      else f.store.update(id, { status });
      await f.bot.flush();
      assert.equal(
        f
          .sent()
          .some((c) =>
            c.data.text.startsWith("Reminder: this session is still awaiting"),
          ),
        false,
      );
      if (status === "past") {
        f.store.db
          .prepare("UPDATE slots SET start=?,end=? WHERE id=?")
          .run(date(1), date(2), a);
        await f.bot.flush();
        assert.equal(
          f
            .sent()
            .filter((c) =>
              c.data.text.startsWith(
                "Reminder: this session is still awaiting",
              ),
            ).length,
          1,
        );
      }
    } finally {
      f.close();
    }
  }
});

test("pending review excludes consultations and sessions without future reserved time", async () => {
  const f = fixture();
  try {
    const consultation = f.store.create({ ...client, kind: "consultation" });
    const { id, a } = booking(f);
    f.store.db
      .prepare("UPDATE requests SET created=? WHERE id IN (?,?)")
      .run(new Date(Date.now() - 25 * 3600000).toISOString(), consultation, id);
    f.store.db
      .prepare("UPDATE slots SET start=?,end=? WHERE id=?")
      .run(
        new Date(Date.now() - 7200000).toISOString(),
        new Date(Date.now() - 3600000).toISOString(),
        a,
      );
    await f.bot.flush();
    assert.equal(
      f.store.db
        .prepare("SELECT id FROM telegram_outbox WHERE kind='pending-review'")
        .get(),
      undefined,
    );
    assert.equal(
      f.store.overview().requests.find((r) => r.id === id).status,
      "pending",
    );
    assert.equal(
      f.store.db
        .prepare("SELECT count(*) AS n FROM reservations WHERE request_id=?")
        .get(id).n,
      1,
    );
  } finally {
    f.close();
  }
});

test("pending review retries a failed delivery without releasing or duplicating the booking", async () => {
  const f = fixture();
  try {
    const { id, a } = booking(f);
    await f.bot.flush();
    f.store.db
      .prepare("UPDATE requests SET created=? WHERE id=?")
      .run(new Date(Date.now() - 25 * 3600000).toISOString(), id);
    f.failSend(true);
    await f.bot.flush();
    assert.equal(
      f.store.db
        .prepare("SELECT attempts FROM telegram_outbox WHERE id=?")
        .get(`pending-review:${id}`).attempts,
      1,
    );
    f.failSend(false);
    f.store.db
      .prepare("UPDATE telegram_outbox SET next_attempt=0 WHERE id=?")
      .run(`pending-review:${id}`);
    await f.bot.flush();
    await f.bot.flush();
    assert.equal(
      f.store.db
        .prepare(
          "SELECT count(*) AS n FROM telegram_outbox WHERE kind='pending-review' AND sent=1",
        )
        .get().n,
      1,
    );
    assert.equal(
      f.store.available().some((s) => s.id === a),
      false,
    );
    assert.equal(
      f.store.overview().requests.find((r) => r.id === id).status,
      "pending",
    );
  } finally {
    f.close();
  }
});
function booking(f) {
  const a = f.store.saveSlot(null, date(0), date(1)),
    b = f.store.saveSlot(null, date(2), date(3));
  const id = f.store.create({ ...client, kind: "session", slotId: a });
  return { id, a, b };
}

test("cancelling replaces the card and confirmation with the list and releases every interval", async () => {
  const f = fixture();
  try {
    const { id, a, b } = booking(f);
    f.store.update(id, { slotIds: [a, b], status: "confirmed" });
    await f.bot.flush();
    const card = f.edits().at(-1) || f.sent()[0];
    const before = f.sent().length;
    await f.callback(f.button(card, "Cancel"));
    const prompt = f.edits().at(-1);
    assert.match(prompt.data.text, /Cancel the booking/);
    assert.equal(f.sent().length, before);
    await f.callback(f.button(prompt, "Yes, cancel"));
    assert.equal(f.store.overview().requests[0].status, "cancelled");
    assert.equal(f.store.available().length, 2);
    assert.match(f.edits().at(-1).data.text, /Sessions this week/);
    assert.equal(
      f.store.db
        .prepare("SELECT * FROM telegram_cards WHERE request_id=?")
        .get(id),
      undefined,
    );
    await f.bot.flush();
    assert.equal(f.sent().length, before);
  } finally {
    f.close();
  }
});

test("closing a consultation returns to the list in the same message without restoring the closed card", async () => {
  const f = fixture();
  try {
    const id = f.store.create({ ...client, kind: "consultation" });
    await f.bot.flush();
    const before = f.sent().length;
    await f.callback(f.button(f.sent()[0], "Close consultation"));
    assert.equal(f.store.overview().requests[0].status, "completed");
    assert.match(f.edits().at(-1).data.text, /Consultations/);
    assert.doesNotMatch(f.edits().at(-1).data.text, /Client/);
    assert.equal(
      f.store.db
        .prepare("SELECT * FROM telegram_cards WHERE request_id=?")
        .get(id),
      undefined,
    );
    await f.bot.flush();
    assert.equal(f.sent().length, before);
  } finally {
    f.close();
  }
});

test("completion reminder waits for the last interval, sends once, and completes through the bot", async () => {
  let now = Date.now();
  const f = fixture(true, { clock: () => now });
  try {
    const { id, a, b } = booking(f);
    f.store.update(id, { slotIds: [a, b], status: "confirmed" });
    await f.bot.flush();
    const slots = f.store.overview().slots;
    now = Date.parse(slots.find((s) => s.id === a).end) + 1;
    await f.bot.flush();
    assert.equal(
      f.sent().some((c) => c.data.text.includes("should now be finished")),
      false,
    );
    now = Date.parse(slots.find((s) => s.id === b).end) + 1;
    await f.bot.flush();
    const reminder = f
      .sent()
      .find((c) => c.data.text.includes("should now be finished"));
    assert.ok(reminder);
    await f.bot.flush();
    assert.equal(
      f.sent().filter((c) => c.data.text.includes("should now be finished"))
        .length,
      1,
    );
    await f.callback(f.button(reminder, "Mark completed"));
    assert.equal(f.store.overview().requests[0].status, "completed");
    assert.match(f.edits().at(-1).data.text, /marked as completed/);
  } finally {
    f.close();
  }
});

test("a queued completion reminder is discarded after rescheduling or cancellation", async () => {
  for (const operation of ["move", "cancel"]) {
    let now = Date.now();
    const f = fixture(true, { clock: () => now });
    try {
      const { id, a, b } = booking(f);
      f.store.update(id, { status: "confirmed" });
      now =
        Date.parse(f.store.overview().slots.find((s) => s.id === a).end) + 1;
      f.bot.scheduleReminders();
      f.store.update(
        id,
        operation === "move" ? { slotIds: [b] } : { status: "cancelled" },
      );
      await f.bot.flush();
      assert.equal(
        f.sent().some((c) => c.data.text.includes("should now be finished")),
        false,
      );
    } finally {
      f.close();
    }
  }
});

test("bot messages, buttons and registered command descriptions are English", async () => {
  const f = fixture();
  try {
    await f.bot.start();
    booking(f);
    await f.bot.flush();
    await f.bot.handle(f.message("/help"));
    await f.bot.handle(f.message("/menu"));
    const text = JSON.stringify(
      f.calls.filter((c) =>
        ["sendMessage", "editMessageText", "setMyCommands"].includes(c.method),
      ),
    );
    assert.doesNotMatch(text, /[А-Яа-яЁё]/);
    assert.ok(
      f.calls
        .find((c) => c.method === "setMyCommands")
        .data.commands.some((c) => c.command === "consultations"),
    );
    assert.ok(
      f.sent().some((c) => c.data.text.includes("Awaiting confirmation")),
    );
  } finally {
    f.close();
  }
});

test("consultations menu contains only open consultations, including legacy request links", async () => {
  const f = fixture();
  try {
    booking(f);
    f.store.create({
      ...client,
      name: "Open consultation",
      kind: "consultation",
    });
    const closed = f.store.create({
      ...client,
      name: "Closed consultation",
      kind: "consultation",
    });
    f.store.update(closed, { status: "completed" });
    for (const command of ["/consultations", "/requests"]) {
      await f.bot.handle(f.message(command));
      const text = f.sent().at(-1).data.text;
      assert.match(text, /Open consultation/);
      assert.doesNotMatch(text, /Closed consultation|Flowers|Client/);
    }
  } finally {
    f.close();
  }
});

test("available intervals paginate and are rechecked when menu buttons are pressed", async () => {
  const f = fixture();
  try {
    for (let i = 0; i < 11; i++)
      f.store.saveSlot(null, date(i * 2), date(i * 2 + 1));
    await f.bot.handle(f.message("/available"));
    assert.match(f.sent().at(-1).data.text, /Total: 11 · Page 1\/2/);
    const next = f.button(f.sent().at(-1), "Next →");
    const slotId = f.store.available()[10].id;
    f.store.create({ ...client, kind: "session", slotId });
    await f.callback(next);
    assert.match(f.edits().at(-1).data.text, /Total: 10 · Page 1\/1/);
  } finally {
    f.close();
  }
});

test("week is Monday–Sunday in studio time, includes boundary-spanning sessions and keeps move buttons", async () => {
  const f = fixture(true, { clock: () => Date.parse("2099-06-03T12:00:00Z") });
  try {
    const slotId = f.store.saveSlot(
      null,
      "2099-05-31T23:00:00-04:00",
      "2099-06-01T02:00:00-04:00",
    );
    f.store.create({ ...client, kind: "session", slotId });
    await f.bot.handle(f.message("/week"));
    const list = f.sent().at(-1);
    assert.match(list.data.text, /Mon–Sun/);
    assert.match(list.data.text, /Client/);
    assert.doesNotMatch(list.data.text, /Flowers|Placement/);
    const count = f.sent().length;
    await f.callback(
      f.buttons(list).find((b) => b.text.startsWith("Details")).callback_data,
    );
    assert.equal(f.sent().length, count);
    assert.match(f.edits().at(-1).data.text, /Flowers/);
    assert.ok(f.button(f.edits().at(-1), "Reschedule / add time"));
    await f.callback(f.button(f.edits().at(-1), "← Back to list"));
    assert.doesNotMatch(f.edits().at(-1).data.text, /Flowers/);
  } finally {
    f.close();
  }
});

test("pairing requires the secret, expires, is single-use and revokes old sessions", async () => {
  const f = fixture(false);
  try {
    await f.bot.start();
    const pair = f.bot.pairing(),
      secret = new URL(pair.url).searchParams.get("start");
    f.security.session({ agent: "test", ip: "127.0.0.1" });
    await f.bot.handle(f.message("/start"));
    assert.equal(f.security.enabled(), false);
    await f.bot.handle(f.message("/start pair_" + "0".repeat(40)));
    assert.equal(f.security.enabled(), false);
    const saved = JSON.parse(f.store.getSetting("telegram_pair"));
    f.store.setSetting(
      "telegram_pair",
      JSON.stringify({ ...saved, expires: Date.now() - 1 }),
    );
    await f.bot.handle(f.message("/start " + secret));
    assert.equal(f.security.enabled(), false);
    f.store.setSetting("telegram_pair", JSON.stringify(saved));
    await f.bot.handle(f.message("/start " + secret));
    assert.equal(f.store.getSetting("telegram_owner"), "12345");
    assert.equal(
      f.store.db.prepare("SELECT count(*) AS n FROM sessions").get().n,
      0,
    );
    await f.bot.handle(f.message("/start " + secret, 999));
    assert.equal(f.store.getSetting("telegram_owner"), "12345");
  } finally {
    f.close();
  }
});

test("only the owner can confirm; replayed and stale buttons cannot change a booking", async () => {
  const f = fixture();
  try {
    const { id } = booking(f);
    await f.bot.flush();
    const first = f.sent()[0],
      confirm = f.button(first, "✓ Confirm"),
      cancel = f.button(first, "Cancel");
    await f.callback(confirm, 999);
    assert.equal(f.store.overview().requests[0].status, "pending");
    await f.callback(confirm);
    await f.callback(confirm);
    await f.callback(cancel);
    assert.equal(f.store.overview().requests[0].status, "confirmed");
    assert.equal(f.store.overview().requests[0].revision, 1);
    await f.bot.flush();
    await f.callback(f.button(f.edits().at(-1), "Cancel"));
    await f.callback(f.button(f.edits().at(-1), "Yes, cancel"));
    assert.equal(
      f.store.overview().requests.find((r) => r.id === id).status,
      "cancelled",
    );
    assert.equal(f.store.available().length, 2);
  } finally {
    f.close();
  }
});

test("bot can add intervals atomically, and older wizard steps are rejected", async () => {
  const f = fixture();
  try {
    const { a, b } = booking(f);
    await f.bot.flush();
    await f.callback(f.button(f.sent()[0], "Reschedule / add time"));
    const first = f.sent().at(-1),
      add = f
        .buttons(first)
        .find((row) => row.text.includes("–") && !row.text.startsWith("✓"));
    await f.callback(add.callback_data);
    const afterToggle = f.sent().at(-1);
    await f.callback(f.button(first, "Review selected times"));
    assert.equal(f.sent().at(-1), afterToggle);
    await f.callback(f.button(afterToggle, "Review selected times"));
    await f.callback(f.button(f.sent().at(-1), "Save selected times"));
    assert.deepEqual(
      f.store.overview().requests[0].slotIds.sort(),
      [a, b].sort(),
    );
    assert.equal(f.store.available().length, 0);
  } finally {
    f.close();
  }
});

test("outbox retries after network failure and reminders are persisted and deduplicated", async () => {
  const f = fixture();
  try {
    const { id, a } = booking(f);
    f.failSend(true);
    await f.bot.flush();
    assert.equal(
      f.store.db
        .prepare("SELECT attempts FROM telegram_outbox WHERE request_id=?")
        .get(id).attempts,
      1,
    );
    f.failSend(false);
    f.store.db.exec("UPDATE telegram_outbox SET next_attempt=0");
    await f.bot.flush();
    f.store.update(id, { status: "confirmed" });
    f.store.db
      .prepare("UPDATE slots SET start=?,end=? WHERE id=?")
      .run(
        new Date(Date.now() + 3600000).toISOString(),
        new Date(Date.now() + 7200000).toISOString(),
        a,
      );
    await f.bot.flush();
    await f.bot.flush();
    assert.equal(
      f.sent().filter((c) => c.data.text.startsWith("Reminder: session in"))
        .length,
      1,
    );
    assert.equal(
      f.store.db
        .prepare(
          "SELECT count(*) AS n FROM telegram_outbox WHERE kind='reminder' AND sent=1",
        )
        .get().n,
      1,
    );
  } finally {
    f.close();
  }
});

test("login approval is bound to browser secret, expires and can only be claimed once", () => {
  const f = fixture();
  try {
    const c = f.security.challenge("login", { agent: "PC", ip: "127.0.0.1" });
    assert.throws(() => f.security.claimLogin(c.challengeId, "wrong"));
    assert.equal(
      f.security.claimLogin(c.challengeId, c.challengeSecret).status,
      "pending",
    );
    f.security.approve(c.challengeId, true);
    const result = f.security.claimLogin(c.challengeId, c.challengeSecret);
    assert.equal(result.status, "approved");
    assert.ok(
      f.store.db
        .prepare("SELECT id FROM sessions WHERE id=?")
        .get(digest(result.token)),
    );
    assert.throws(
      () => f.security.claimLogin(c.challengeId, c.challengeSecret),
      /already used/,
    );
    const expired = f.security.challenge("login", {});
    f.store.db
      .prepare("UPDATE approvals SET expires=? WHERE id=?")
      .run(Date.now() - 1, expired.challengeId);
    assert.throws(
      () => f.security.approve(expired.challengeId, true),
      /expired/,
    );
    assert.throws(
      () => f.security.claimLogin(expired.challengeId, expired.challengeSecret),
      /expired/,
    );
  } finally {
    f.close();
  }
});

test("password changes require current browser approval, revoke sessions, and recovery codes work once", async () => {
  const f = fixture();
  try {
    const token = f.security.session({ agent: "PC", ip: "127.0.0.1" }),
      sessionId = digest(token);
    const c = f.security.challenge("password", { sessionId });
    assert.throws(
      () =>
        f.security.changePassword(
          c.challengeId,
          c.challengeSecret,
          sessionId,
          "new-test-password-123",
        ),
      /Approve/,
    );
    f.security.approve(c.challengeId, true);
    assert.throws(
      () =>
        f.security.changePassword(
          c.challengeId,
          c.challengeSecret,
          "other-session",
          "new-test-password-123",
        ),
      /Approve/,
    );
    f.security.changePassword(
      c.challengeId,
      c.challengeSecret,
      sessionId,
      "new-test-password-123",
    );
    assert.equal(await f.security.verify("test-password-123"), false);
    assert.equal(await f.security.verify("new-test-password-123"), true);
    assert.equal(
      f.store.db.prepare("SELECT count(*) AS n FROM sessions").get().n,
      0,
    );
    assert.equal(
      f.store.db.prepare("SELECT count(*) AS n FROM approvals").get().n,
      0,
    );
    const codes = f.security.recoveryCodes();
    assert.equal(codes.length, 10);
    assert.equal(f.security.consumeRecovery(codes[0]), true);
    assert.equal(f.security.consumeRecovery(codes[0]), false);
    f.security.recoveryCodes();
    assert.equal(f.security.consumeRecovery(codes[1]), false);
  } finally {
    f.close();
  }
});
