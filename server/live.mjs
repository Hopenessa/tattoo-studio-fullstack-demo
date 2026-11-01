import { clientIp } from "./client-ip.mjs";
import { activeSession } from "./session.mjs";
export function createLiveUpdates(store, timezone) {
  const clients = new Set();
  let publicVersion = "",
    adminVersion = "";
  const emit = (res, event, data) => {
    if (
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) === false
    )
      res.destroy();
  };
  function subscribe(req, res, sessionId = null) {
    const ip = clientIp(req);
    const group = sessionId ? "admin" : "public";
    const sameGroup = [...clients].filter((client) => client.group === group);
    if (
      sameGroup.length >= (sessionId ? 20 : 100) ||
      sameGroup.filter((c) => c.ip === ip).length >= (sessionId ? 10 : 6)
    )
      throw Object.assign(
        new Error("Too many live connections. Please try again shortly."),
        { status: 429, retryAfter: 10 },
      );
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    const client = { res, sessionId, ip, group };
    clients.add(client);
    res.on("close", () => clients.delete(client));
    if (sessionId) emit(res, "change", {});
    else emit(res, "availability", { slots: store.available(), timezone });
  }
  function tick() {
    if (!clients.size) return;
    const availability = JSON.stringify({ slots: store.available(), timezone });
    const overview = [...clients].some((c) => c.sessionId)
      ? JSON.stringify(store.overview())
      : "";
    const publicChanged = availability !== publicVersion,
      adminChanged = overview !== adminVersion;
    publicVersion = availability;
    adminVersion = overview;
    for (const client of clients) {
      if (client.sessionId) {
        const valid = activeSession(store.db, client.sessionId);
        if (!valid) {
          emit(client.res, "signed-out", {});
          client.res.end();
          clients.delete(client);
          continue;
        }
        if (adminChanged) emit(client.res, "change", {});
      } else if (publicChanged)
        emit(client.res, "availability", JSON.parse(availability));
    }
  }
  const timer = setInterval(tick, 500);
  timer.unref();
  const heartbeat = setInterval(() => {
    for (const { res } of clients)
      if (res.write(": heartbeat\n\n") === false) res.destroy();
  }, 15000);
  heartbeat.unref();
  return {
    subscribe,
    tick,
    close() {
      clearInterval(timer);
      clearInterval(heartbeat);
      for (const { res } of clients) res.end();
      clients.clear();
    },
  };
}
