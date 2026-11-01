import { randomBytes } from "node:crypto";
import { digest } from "./security.mjs";
import { acceptOwnerTransfer } from "./owner-transfer.mjs";

export function telegramClient(token) {
  return async (method, data = {}) => {
    let response;
    try {
      response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(method === "getUpdates" ? 35000 : 15000),
      });
    } catch {
      throw new Error("Telegram network connection failed.");
    }
    const result = await response.json();
    if (!result.ok) {
      const error = new Error(
        `Telegram ${method} failed (${result.error_code || response.status}).`,
      );
      error.retryAfter = result.parameters?.retry_after;
      throw error;
    }
    return result.result;
  };
}

export function createTelegram({
  store,
  security,
  call,
  timezone = "America/Detroit",
  adminUrl = "http://127.0.0.1:5184",
  logger = console,
  clock = () => Date.now(),
}) {
  const { db } = store;
  db.exec(
    "CREATE TABLE IF NOT EXISTS telegram_wizards(id TEXT PRIMARY KEY,request_id TEXT NOT NULL,revision INTEGER NOT NULL,selected TEXT NOT NULL,page INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL)",
  );
  let running = false,
    processing = false,
    username = "",
    lastError = "",
    timer;
  const owner = () => store.getSetting("telegram_owner");
  const dateFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const timeFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const interval = (s) =>
    `${dateFormat.format(new Date(s.start))}–${timeFormat.format(new Date(s.end))}`;
  const request = (id) => store.overview().requests.find((r) => r.id === id);
  const statusLabels = {
    pending: "Awaiting confirmation",
    confirmed: "Confirmed",
    cancelled: "Cancelled",
    completed: "Completed",
  };
  const designLabels = {
    custom: "Custom design needed",
    own: "Own design / reference",
    unsure: "Would like advice",
  };
  const sessionEnd = (r) =>
    store
      .overview()
      .slots.filter((s) => r.slotIds.includes(s.id))
      .reduce((end, s) => (!end || s.end > end ? s.end : end), null);
  function action(text, payload, ttl = 20 * 60000) {
    const id = randomBytes(12).toString("hex");
    db.prepare("INSERT INTO telegram_actions VALUES(?,?,?)").run(
      id,
      JSON.stringify(payload),
      Date.now() + ttl,
    );
    return { text, callback_data: id };
  }
  function details(r, title = "") {
    const slots = store
      .overview()
      .slots.filter((s) => r.slotIds.includes(s.id));
    const lines = [
      title,
      r.kind === "session" ? "SESSION" : "CONSULTATION",
      `Client: ${r.name}`,
      `Status: ${statusLabels[r.status]}`,
      ...slots.map((s) => interval(s)),
      `Timezone: ${timezone}`,
      `Idea: ${r.idea.slice(0, 1900)}`,
    ];
    if (r.kind === "session")
      lines.push(`Placement: ${r.placement}`, `Size: ${r.size}`);
    lines.push(
      `Design: ${designLabels[r.design]}`,
      `Contact (${{ instagram: "Instagram", telegram: "Telegram (legacy)", whatsapp: "WhatsApp", phone: "Phone" }[r.method] || r.method}): ${r.contact}`,
    );
    return lines.filter(Boolean).join("\n");
  }
  function keyboard(r, context = {}) {
    const rows = [],
      base = { requestId: r.id, revision: r.revision, ...context };
    if (r.method === "instagram")
      rows.push([
        {
          text: "Contact client on Instagram",
          url:
            "https://www.instagram.com/" +
            encodeURIComponent(r.contact.replace(/^@/, "")) +
            "/",
        },
      ]);
    if (r.method === "whatsapp")
      rows.push([
        {
          text: "Contact client on WhatsApp",
          url: "https://wa.me/" + r.contact.replace(/\D/g, ""),
        },
      ]);
    if (r.status === "pending" && r.kind === "session")
      rows.push([action("✓ Confirm", { ...base, type: "confirm" })]);
    if (
      r.kind === "session" &&
      r.status === "confirmed" &&
      sessionEnd(r) &&
      Date.parse(sessionEnd(r)) <= clock()
    )
      rows.push([
        action("Mark completed", { ...base, type: "complete" }, 7 * 86400000),
      ]);
    if (["pending", "confirmed"].includes(r.status)) {
      if (r.kind === "session")
        rows.push([action("Reschedule / add time", { ...base, type: "move" })]);
      else
        rows.push([action("Close consultation", { ...base, type: "close" })]);
      rows.push([action("Cancel", { ...base, type: "cancel" })]);
    }
    if (adminUrl.startsWith("https://"))
      rows.push([{ text: "Open admin panel", url: adminUrl }]);
    return { inline_keyboard: rows };
  }
  async function send(text, markup) {
    return call("sendMessage", {
      chat_id: owner(),
      text,
      reply_markup: markup,
      link_preview_options: { is_disabled: true },
    });
  }
  async function card(r, title = "") {
    return send(details(r, title), keyboard(r));
  }
  async function refreshCard(r) {
    const message = db
      .prepare("SELECT message_id FROM telegram_cards WHERE request_id=?")
      .get(r.id);
    if (message) {
      try {
        await call("editMessageText", {
          chat_id: owner(),
          message_id: message.message_id,
          text: details(r),
          reply_markup: keyboard(r),
        });
        return;
      } catch {
      }
    }
    const sent = await card(r);
    db.prepare(
      "INSERT INTO telegram_cards VALUES(?,?) ON CONFLICT(request_id) DO UPDATE SET message_id=excluded.message_id",
    ).run(r.id, sent.message_id);
  }
  function pairing() {
    if (owner())
      throw Object.assign(new Error("Telegram is already paired."), {
        status: 409,
      });
    if (!username || !running)
      throw Object.assign(
        new Error("Telegram is not connected yet. Try again shortly."),
        { status: 503 },
      );
    const secret = randomBytes(20).toString("hex"),
      expires = Date.now() + 10 * 60000;
    store.setSetting(
      "telegram_pair",
      JSON.stringify({ hash: digest(secret), expires }),
    );
    return { url: `https://t.me/${username}?start=pair_${secret}`, expires };
  }
  function pendingReviewDue(r, slots, now) {
    return (
      r?.kind === "session" &&
      r.status === "pending" &&
      Number.isFinite(Date.parse(r.created)) &&
      now - Date.parse(r.created) >= 24 * 3600000 &&
      slots.some((s) => r.slotIds.includes(s.id) && Date.parse(s.end) > now)
    );
  }
  function scheduleReminders(now = clock()) {
    const overview = store.overview();
    for (const r of overview.requests)
      if (pendingReviewDue(r, overview.slots, now))
        store.enqueue(
          "pending-review",
          r.id,
          {},
          r.revision,
          `pending-review:${r.id}`,
        );

    for (const r of store
      .overview()
      .requests.filter(
        (r) => r.kind === "session" && r.status === "confirmed",
      )) {
      const slots = store
        .overview()
        .slots.filter((s) => r.slotIds.includes(s.id));
      const startsByDay = new Map();
      const end = sessionEnd(r);
      if (end && Date.parse(end) <= now)
        store.enqueue(
          "completion",
          r.id,
          { end },
          r.revision,
          `completion:${r.id}:${end}`,
        );
      for (const s of slots) {
        const day = new Intl.DateTimeFormat("en-CA", {
          timeZone: timezone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(s.start));
        if (!startsByDay.has(day) || s.start < startsByDay.get(day))
          startsByDay.set(day, s.start);
      }
      for (const start of startsByDay.values())
        if (Date.parse(start) > now && Date.parse(start) - now <= 2 * 3600000)
          store.enqueue(
            "reminder",
            r.id,
            { start },
            r.revision,
            `reminder:${r.id}:${start}`,
          );
    }
  }
  async function flush() {
    if (processing || !owner()) return;
    processing = true;
    try {
      scheduleReminders();
      db.prepare("DELETE FROM telegram_actions WHERE expires<?").run(
        Date.now(),
      );
      db.prepare("DELETE FROM telegram_wizards WHERE expires<?").run(
        Date.now(),
      );
      db.prepare("DELETE FROM approvals WHERE expires<?").run(
        Date.now() - 86400000,
      );
      const jobs = db
        .prepare(
          "SELECT * FROM telegram_outbox WHERE sent=0 AND next_attempt<=? ORDER BY rowid LIMIT 10",
        )
        .all(Date.now());
      for (const job of jobs) {
        try {
          const payload = JSON.parse(job.payload);
          if (job.kind === "booking") {
            const r = request(job.request_id);
            if (
              r &&
              (!["cancelled", "completed"].includes(r.status) ||
                db
                  .prepare(
                    "SELECT message_id FROM telegram_cards WHERE request_id=?",
                  )
                  .get(r.id))
            ) {
              if (
                job.revision === 0 &&
                !db
                  .prepare("SELECT * FROM telegram_cards WHERE request_id=?")
                  .get(r.id)
              ) {
                const sent = await card(r, "New request");
                db.prepare(
                  "INSERT INTO telegram_cards VALUES(?,?) ON CONFLICT(request_id) DO UPDATE SET message_id=excluded.message_id",
                ).run(r.id, sent.message_id);
              } else if (
                !["completed", "cancelled"].includes(r.status) ||
                db
                  .prepare(
                    "SELECT message_id FROM telegram_cards WHERE request_id=?",
                  )
                  .get(r.id)
              )
                await refreshCard(r);
            }
          }
          if (job.kind === "pending-review") {
            const r = request(job.request_id);
            if (pendingReviewDue(r, store.overview().slots, clock()))
              await card(
                r,
                "Reminder: this session is still awaiting confirmation. Please contact the client to confirm, reschedule or cancel. The reserved time is still held.",
              );
            else if (r?.kind === "session" && r.status === "pending") {
              db.prepare(
                "DELETE FROM telegram_outbox WHERE id=? AND sent=0",
              ).run(job.id);
              continue;
            }
          }
          if (job.kind === "reminder") {
            const r = request(job.request_id),
              slots = store.overview().slots;
            const start = payload.start;
            const relevant =
              r &&
              r.status === "confirmed" &&
              r.slotIds.some((id) =>
                slots.some((s) => s.id === id && s.start === start),
              );
            if (relevant && Date.parse(start) > Date.now()) {
              const minutes = Math.ceil(
                (Date.parse(start) - Date.now()) / 60000,
              );
              await card(r, `Reminder: session in ${minutes} minutes.`);
            }
          }
          if (job.kind === "security") await send(payload.text);
          if (job.kind === "completion") {
            const r = request(job.request_id);
            if (
              r &&
              r.kind === "session" &&
              r.status === "confirmed" &&
              sessionEnd(r) === payload.end &&
              Date.parse(payload.end) <= clock()
            )
              await card(
                r,
                "This session should now be finished. Please mark it as completed when you are done.",
              );
          }
          if (job.kind === "approval") {
            const a = db
              .prepare("SELECT * FROM approvals WHERE id=?")
              .get(payload.id);
            if (a && a.status === "pending" && a.expires > Date.now()) {
              const context = JSON.parse(a.context);
              await send(
                `${a.kind === "login" ? "ADMIN SIGN-IN" : a.kind === "recovery" ? "NEW RECOVERY CODES" : "PASSWORD CHANGE"}\nRequest code: ${a.id.slice(0, 6).toUpperCase()}\nBrowser: ${context.agent}\nIP: ${context.ip}\nTime: ${dateFormat.format(new Date(a.expires - 5 * 60000))} (${timezone})\nApprove only a request you initiated. Expires in 5 minutes.`,
                {
                  inline_keyboard: [
                    [
                      action(
                        "Approve",
                        { type: "approve", id: a.id, allow: true },
                        5 * 60000,
                      ),
                      action(
                        "Decline",
                        { type: "approve", id: a.id, allow: false },
                        5 * 60000,
                      ),
                    ],
                  ],
                },
              );
            }
          }
          db.prepare("UPDATE telegram_outbox SET sent=1 WHERE id=?").run(
            job.id,
          );
          lastError = "";
        } catch (error) {
          const delay = error.retryAfter
            ? error.retryAfter * 1000
            : Math.min(300000, 2000 * 2 ** Math.min(job.attempts, 7));
          db.prepare(
            "UPDATE telegram_outbox SET attempts=attempts+1,next_attempt=? WHERE id=?",
          ).run(Date.now() + delay, job.id);
          lastError = "Telegram delivery failed; retry scheduled.";
          break;
        }
      }
    } finally {
      processing = false;
    }
  }
  function wizardSlots(r) {
    const all = store.overview();
    return all.slots.filter(
      (s) =>
        Date.parse(s.start) > Date.now() &&
        !all.requests.some(
          (other) => other.id !== r.id && other.slotIds.includes(s.id),
        ),
    );
  }
  async function showWizard(w, confirm = false) {
    const r = request(w.request_id),
      slots = wizardSlots(r),
      selected = JSON.parse(w.selected),
      page = Math.min(w.page, Math.max(0, Math.ceil(slots.length / 6) - 1));
    const context = { type: "wizard", wizardId: w.id, version: w.version };
    const rows = [];
    if (!confirm)
      for (const s of slots.slice(page * 6, page * 6 + 6))
        rows.push([
          action(`${selected.includes(s.id) ? "✓ " : ""}${interval(s)}`, {
            ...context,
            op: "toggle",
            slotId: s.id,
          }),
        ]);
    if (!confirm) {
      const pages = [];
      if (page > 0)
        pages.push(action("←", { ...context, op: "page", page: page - 1 }));
      if ((page + 1) * 6 < slots.length)
        pages.push(action("→", { ...context, op: "page", page: page + 1 }));
      if (pages.length) rows.push(pages);
      if (selected.length)
        rows.push([
          action("Review selected times", { ...context, op: "review" }),
        ]);
    } else {
      rows.push([action("Save selected times", { ...context, op: "save" })]);
      rows.push([action("Back to selection", { ...context, op: "back" })]);
    }
    rows.push([action("Keep original booking", { ...context, op: "abort" })]);
    const chosen = slots.filter((s) => selected.includes(s.id));
    await send(
      `${confirm ? "Confirm the new schedule" : "Choose intervals: tap to select or remove"}\nClient: ${r.name}\n${chosen.length ? chosen.map(interval).join("\n") : "No intervals selected yet"}\n${timezone}\nThe original time stays reserved until you save. Gaps between selected intervals remain breaks.`,
      { inline_keyboard: rows },
    );
  }
  const localDay = (value) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(value));
  function weekRange() {
    const today = localDay(clock());
    const date = new Date(today + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    const start = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() + 6);
    return { start, end: date.toISOString().slice(0, 10) };
  }
  const displayDay = (day) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(day + "T12:00:00Z"));
  const viewButtons = () => ({
    inline_keyboard: [
      [
        action("Available times", {
          type: "view",
          view: "available",
          page: 0,
        }),
      ],
      [action("This week’s sessions", { type: "view", view: "week", page: 0 })],
      [
        action("Today’s sessions", { type: "view", view: "today", page: 0 }),
        action("Consultations", {
          type: "view",
          view: "consultations",
          page: 0,
        }),
      ],
    ],
  });
  const showMenu = () =>
    send(
      `Demo Tattoo Studio schedule\nChoose a view. Studio timezone: ${timezone}.\nUse “Reschedule / add time” in a session’s details.`,
      viewButtons(),
    );
  async function renderView(text, markup, messageId) {
    if (!messageId) return send(text, markup);
    return call("editMessageText", {
      chat_id: owner(),
      message_id: messageId,
      text,
      reply_markup: markup,
      link_preview_options: { is_disabled: true },
    });
  }
  async function showView(view, page = 0, messageId) {
    if (view === "requests") view = "consultations";
    if (
      !["available", "week", "today", "requests", "consultations"].includes(
        view,
      )
    )
      throw new Error("Unknown view. Open /menu.");
    const overview = store.overview(),
      today = localDay(clock()),
      week = weekRange();
    const intersects = (slot, start, end) =>
      localDay(slot.start) <= end &&
      localDay(Date.parse(slot.end) - 1) >= start;
    const matching = (r) =>
      overview.slots.filter(
        (s) =>
          r.slotIds.includes(s.id) &&
          (view === "week"
            ? intersects(s, week.start, week.end)
            : view === "today"
              ? intersects(s, today, today)
              : true),
      );
    let list =
      view === "available"
        ? store.available()
        : overview.requests.filter(
            (r) =>
              ["pending", "confirmed"].includes(r.status) &&
              (view === "consultations"
                ? r.kind === "consultation"
                : view === "requests" ||
                  (r.kind === "session" && matching(r).length)),
          );
    if (view !== "available")
      list.sort((a, b) =>
        (matching(a)[0]?.start || a.created).localeCompare(
          matching(b)[0]?.start || b.created,
        ),
      );
    if (view !== "available")
      list = list
        .flatMap((r) => {
          const slots = matching(r);
          return slots.length
            ? slots.map((slot) => ({ r, slot }))
            : [{ r, slot: null }];
        })
        .sort((a, b) =>
          (a.slot?.start || a.r.created).localeCompare(
            b.slot?.start || b.r.created,
          ),
        );
    const size = view === "available" ? 10 : 8,
      pages = Math.max(1, Math.ceil(list.length / size));
    page = Math.max(0, Math.min(Number.isInteger(page) ? page : 0, pages - 1));
    const title =
      view === "available"
        ? "Available times"
        : view === "week"
          ? `Sessions this week: ${displayDay(week.start)} — ${displayDay(week.end)} (Mon–Sun)`
          : view === "today"
            ? `Sessions today: ${displayDay(today)}`
            : view === "consultations"
              ? "Consultations"
              : "Active requests";
    const slice = list.slice(page * size, (page + 1) * size);
    const navigation = [];
    if (page > 0)
      navigation.push(
        action("← Previous", { type: "view", view, page: page - 1 }),
      );
    if (page + 1 < pages)
      navigation.push(action("Next →", { type: "view", view, page: page + 1 }));
    const markup = viewButtons();
    if (navigation.length) markup.inline_keyboard.unshift(navigation);
    if (view === "available")
      return renderView(
        `${title}\n${timezone}\n${slice.length ? slice.map(interval).join("\n") : "There are no available upcoming intervals."}\n\nOnly published, unreserved intervals are shown.\nTotal: ${list.length} · Page ${page + 1}/${pages}`,
        markup,
        messageId,
      );
    const lines = slice.map(
      ({ r, slot }, index) =>
        `${index + 1}. ${slot ? interval(slot) : "Consultation"} · ${r.name.replace(/[\r\n]+/g, " ")}`,
    );
    const detailRows = slice.map(({ r }, index) => [
      action(`Details ${index + 1} · ${r.name.slice(0, 40)}`, {
        type: "detail",
        requestId: r.id,
        view,
        page,
      }),
    ]);
    markup.inline_keyboard.unshift(...detailRows);
    return renderView(
      `${title}\n${timezone}\n\n${lines.length ? lines.join("\n") : "No matching requests."}\n\nPage ${page + 1}/${pages}`,
      markup,
      messageId,
    );
  }
  async function handleCallback(query) {
    if (
      String(query.from.id) !== owner() ||
      query.message?.chat.type !== "private" ||
      String(query.message.chat.id) !== owner()
    )
      return;
    const row = db
      .prepare("SELECT * FROM telegram_actions WHERE id=?")
      .get(String(query.data));
    try {
      if (!row || row.expires < Date.now())
        throw new Error(
          "This button has expired. Open /menu or start a new request on the website.",
        );
      db.prepare("DELETE FROM telegram_actions WHERE id=?").run(row.id);
      const a = JSON.parse(row.payload);
      if (a.type === "view") {
        await showView(a.view, a.page, query.message.message_id);
      } else if (a.type === "detail") {
        const r = request(a.requestId);
        if (!r)
          throw new Error(
            "This booking no longer exists. Return to the list using /menu.",
          );
        const markup = keyboard(r, { page: a.page, view: a.view });
        markup.inline_keyboard.push([
          action("← Back to list", {
            type: "view",
            view: a.view,
            page: a.page,
          }),
        ]);
        await renderView(details(r), markup, query.message.message_id);
      } else if (a.type === "approve") {
        security.approve(a.id, a.allow);
        await call("editMessageReplyMarkup", {
          chat_id: owner(),
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [] },
        });
        await send(
          a.allow
            ? "Request approved. Continue in the same browser."
            : "Request declined.",
        );
      } else if (a.type === "revoke") {
        db.exec("DELETE FROM sessions; DELETE FROM approvals;");
        await send(
          "All admin browser sessions have been signed out. Signing in again requires your password and approval.",
        );
      } else if (a.type === "wizard") {
        const w = db
          .prepare("SELECT * FROM telegram_wizards WHERE id=?")
          .get(a.wizardId);
        if (!w || w.expires < Date.now() || w.version !== a.version)
          throw new Error(
            "This step is out of date. Use the most recent message.",
          );
        const r = request(w.request_id);
        if (
          !r ||
          r.revision !== w.revision ||
          !["pending", "confirmed"].includes(r.status)
        )
          throw new Error(
            "This booking has changed. Open /menu and start rescheduling again.",
          );
        let selected = JSON.parse(w.selected);
        if (a.op === "abort") {
          db.prepare("DELETE FROM telegram_wizards WHERE id=?").run(w.id);
          await send(
            "Rescheduling cancelled. The original booking is unchanged.",
          );
        } else if (a.op === "save") {
          store.update(r.id, {
            slotIds: selected,
            expectedRevision: w.revision,
          });
          db.prepare("DELETE FROM telegram_wizards WHERE id=?").run(w.id);
          await send("Booking times updated.");
        } else {
          if (a.op === "toggle") {
            if (!wizardSlots(r).some((s) => s.id === a.slotId))
              throw new Error(
                "This interval has been reserved. Start rescheduling again.",
              );
            selected = selected.includes(a.slotId)
              ? selected.filter((id) => id !== a.slotId)
              : [...selected, a.slotId];
            if (selected.length > 20)
              throw new Error("You can select up to 20 intervals.");
          }
          db.prepare(
            "UPDATE telegram_wizards SET selected=?,page=?,version=version+1 WHERE id=?",
          ).run(
            JSON.stringify(selected),
            a.op === "page" ? a.page : w.page,
            w.id,
          );
          await showWizard(
            db.prepare("SELECT * FROM telegram_wizards WHERE id=?").get(w.id),
            a.op === "review",
          );
        }
      } else {
        const r = request(a.requestId);
        if (
          !r ||
          r.revision !== a.revision ||
          !["pending", "confirmed"].includes(r.status)
        )
          throw new Error(
            "This booking has changed. Open the latest details using /menu.",
          );
        if (a.type === "confirm")
          store.update(r.id, {
            status: "confirmed",
            expectedRevision: a.revision,
          });
        if (a.type === "close") {
          store.update(r.id, {
            status: "completed",
            expectedRevision: a.revision,
          });
          db.prepare(
            "DELETE FROM telegram_cards WHERE request_id=? AND message_id=?",
          ).run(r.id, query.message.message_id);
          await showView(
            "consultations",
            a.page || 0,
            query.message.message_id,
          );
        }
        if (a.type === "complete") {
          const end = sessionEnd(r);
          if (
            r.kind !== "session" ||
            r.status !== "confirmed" ||
            !end ||
            Date.parse(end) > clock()
          )
            throw new Error(
              "This session has not ended or is no longer confirmed.",
            );
          store.update(r.id, {
            status: "completed",
            expectedRevision: a.revision,
          });
          const updated = request(r.id);
          await renderView(
            details(updated, "Session marked as completed."),
            keyboard(updated),
            query.message.message_id,
          );
        }
        if (a.type === "cancel")
          await renderView(
            `Cancel the booking for ${r.name}? The reserved time will become available.`,
            {
              inline_keyboard: [
                [action("Yes, cancel", { ...a, type: "cancel-final" }, 60000)],
                [
                  action("Keep booking", {
                    type: "detail",
                    requestId: r.id,
                    view:
                      a.view ||
                      (r.kind === "consultation" ? "consultations" : "week"),
                    page: a.page || 0,
                  }),
                ],
              ],
            },
            query.message.message_id,
          );
        if (a.type === "cancel-final") {
          store.update(r.id, {
            status: "cancelled",
            expectedRevision: a.revision,
          });
          db.prepare(
            "DELETE FROM telegram_cards WHERE request_id=? AND message_id=?",
          ).run(r.id, query.message.message_id);
          await showView(
            a.view || (r.kind === "consultation" ? "consultations" : "week"),
            a.page || 0,
            query.message.message_id,
          );
        }
        if (a.type === "move") {
          const id = randomBytes(12).toString("hex");
          db.prepare(
            "INSERT INTO telegram_wizards(id,request_id,revision,selected,expires) VALUES(?,?,?,?,?)",
          ).run(
            id,
            r.id,
            r.revision,
            JSON.stringify(r.slotIds),
            Date.now() + 20 * 60000,
          );
          await showWizard(
            db.prepare("SELECT * FROM telegram_wizards WHERE id=?").get(id),
          );
        }
      }
      await call("answerCallbackQuery", {
        callback_query_id: query.id,
        text: "Done",
      });
    } catch (error) {
      await call("answerCallbackQuery", {
        callback_query_id: query.id,
        text:
          error.status || !String(error.message).startsWith("Telegram")
            ? String(error.message).slice(0, 190)
            : "The action could not be completed. Please try again.",
        show_alert: true,
      });
    }
  }
  async function handle(update) {
    if (update.callback_query) return handleCallback(update.callback_query);
    const message = update.message;
    if (!message || message.chat.type !== "private") return;
    const user = String(message.from.id),
      text = message.text || "";
    if (text.startsWith("/start") && text.includes("transfer_")) {
      acceptOwnerTransfer(store, message, clock());
      return;
    }
    if (!owner()) {
      const secret = text.match(/^\/start(?:@\w+)? pair_([a-f0-9]{40})$/)?.[1];
      const pair = JSON.parse(store.getSetting("telegram_pair") || "null");
      if (
        !secret ||
        !pair ||
        pair.expires < Date.now() ||
        digest(secret) !== pair.hash
      )
        return;
      store.transaction(() => {
        store.setSetting("telegram_owner", user);
        store.setSetting(
          "telegram_owner_name",
          message.from.first_name || "Owner",
        );
        store.setSetting("telegram_pair", "null");
        db.exec("DELETE FROM sessions; DELETE FROM approvals;");
      });
      await send(
        "Telegram is connected to Demo Tattoo Studio. New admin sign-ins now require your approval.\n\n/consultations — consultations\n/today — today’s schedule\n/security — security\n/help — help",
      );
      return;
    }
    if (user !== owner() || String(message.chat.id) !== owner()) return;
    if (/^\/(start|help)(?:@\w+)?(?:\s|$)/.test(text))
      return send(
        "Demo Tattoo Studio\n/consultations — consultations\n/today — today’s sessions\n/week — this week’s sessions\n/available — available times\n/menu — schedule menu\n/security — security and sign out all browsers\n\nNew requests arrive automatically. Use the buttons to confirm, cancel or change booking times. Studio timezone: " +
          timezone +
          ".",
        viewButtons(),
      );
    if (text.startsWith("/security"))
      return send(
        "Admin access requires a password and approval here. If you notice an unfamiliar sign-in, sign out all browsers and change your password on the website.",
        {
          inline_keyboard: [
            [action("Sign out all browsers", { type: "revoke" }, 60000)],
          ],
        },
      );
    const command = text.match(
      /^\/(requests|consultations|today|week|available|menu)(?:@\w+)?(?:\s|$)/,
    )?.[1];
    if (command === "menu") return showMenu();
    if (command)
      return showView(command === "requests" ? "consultations" : command);
  }

  async function start() {
    const me = await call("getMe");
    username = me.username;
    const webhook = await call("getWebhookInfo");
    if (webhook.url)
      throw new Error(
        "This bot already has a webhook. Remove or migrate it explicitly before enabling local polling.",
      );
    await call("setMyCommands", {
      commands: [
        { command: "consultations", description: "Consultations" },
        { command: "today", description: "Today’s sessions" },
        { command: "week", description: "This week’s sessions" },
        { command: "available", description: "Available times" },
        { command: "menu", description: "Schedule menu" },
        { command: "security", description: "Security" },
        { command: "help", description: "Help" },
      ],
    });
    running = true;
    timer = setInterval(() => void flush(), 2000);
    timer.unref();
    logger.log(`Telegram connected: @${username}`);
    void (async () => {
      while (running) {
        try {
          const updates = await call("getUpdates", {
            offset: Number(store.getSetting("telegram_offset") || 0),
            timeout: 25,
            allowed_updates: ["message", "callback_query"],
          });
          for (const update of updates) {
            if (!running) break;
            await handle(update);
            store.setSetting("telegram_offset", update.update_id + 1);
          }
          lastError = "";
          store.setSetting(
            "telegram_poll_heartbeat",
            new Date(clock()).toISOString(),
          );
        } catch {
          lastError = "Telegram connection interrupted; retrying.";
          if (running)
            await new Promise((resolve) => setTimeout(resolve, 5000));
        }
      }
    })();
    await flush();
    if (owner() && store.getSetting("telegram_menu_version") !== "en-v1") {
      await showMenu();
      store.setSetting("telegram_menu_version", "en-v1");
    }
  }
  return {
    start,
    stop() {
      running = false;
      clearInterval(timer);
    },
    pairing,
    handle,
    flush,
    scheduleReminders,
    status: () => ({
      configured: true,
      connected: running,
      paired: Boolean(owner()),
      username,
      lastError,
      ownerName: store.getSetting("telegram_owner_name") || null,
      pendingNotifications: db
        .prepare("SELECT COUNT(*) AS count FROM telegram_outbox WHERE sent=0")
        .get().count,
    }),
  };
}
