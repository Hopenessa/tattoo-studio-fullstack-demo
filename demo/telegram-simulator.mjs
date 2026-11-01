import http from "node:http";
import { readFile } from "node:fs/promises";
if (process.env.DEMO_MODE !== "true") throw Error("Use npm run demo.");
const owner = { id: 424242, first_name: "Demo owner", username: "demo_owner" };
let nextUpdate = 1,
  nextMessage = 1,
  toast = "";
const updates = [],
  messages = [];
const json = (res, code, data) => {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
};
async function body(req) {
  let text = "";
  for await (const part of req) {
    text += part;
    if (text.length > 20000) throw Error("Request too large");
  }
  return JSON.parse(text || "{}");
}
const server = http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== "127.0.0.1:8898") {
      res.writeHead(403);
      return res.end();
    }
    const path = new URL(req.url, "http://127.0.0.1:8898").pathname;
    if (req.method === "GET" && path === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
      });
      return res.end(
        await readFile(new URL("./telegram-simulator.html", import.meta.url)),
      );
    }
    if (req.method === "GET" && path === "/state")
      return json(res, 200, { messages, toast });
    if (req.method !== "POST") return json(res, 404, { error: "Not found" });
    if (
      (path === "/command" || path === "/callback") &&
      req.headers.origin !== "http://127.0.0.1:8898"
    )
      return json(res, 403, { error: "Local simulator origin required" });
    const data = await body(req);
    if (path === "/command") {
      if (typeof data.text !== "string" || data.text.length > 500)
        return json(res, 400, { error: "Invalid demo command" });
      updates.push({
        update_id: nextUpdate++,
        message: {
          from: owner,
          chat: { id: owner.id, type: "private" },
          text: data.text,
        },
      });
      return json(res, 200, { ok: true });
    }
    if (path === "/callback") {
      const message = messages.find((m) => m.message_id === data.messageId);
      const valid = message?.reply_markup?.inline_keyboard
        ?.flat()
        .some((b) => b.callback_data === data.data);
      if (!valid)
        return json(res, 409, { error: "This button is no longer available" });
      updates.push({
        update_id: nextUpdate++,
        callback_query: {
          id: "local-query-" + nextUpdate,
          from: owner,
          message: {
            message_id: message.message_id,
            chat: { id: owner.id, type: "private" },
          },
          data: data.data,
        },
      });
      return json(res, 200, { ok: true });
    }
    if (!path.startsWith("/bot/"))
      return json(res, 404, { error: "Not found" });
    const method = path.slice(5);
    let result = true;
    if (method === "getMe")
      result = {
        id: 111111,
        is_bot: true,
        username: "DemoStudio_bot",
        first_name: "Demo Studio Bot",
      };
    else if (method === "getWebhookInfo") result = { url: "" };
    else if (method === "getUpdates") {
      await new Promise((r) => setTimeout(r, 800));
      result = updates.filter((x) => x.update_id >= Number(data.offset || 0));
      while (updates.length && updates[0].update_id < Number(data.offset || 0))
        updates.shift();
    } else if (method === "sendMessage") {
      if (String(data.chat_id) !== String(owner.id))
        return json(res, 200, {
          ok: false,
          error_code: 400,
          description: "Only the local demo owner exists",
        });
      result = {
        message_id: nextMessage++,
        text: data.text || "",
        reply_markup: data.reply_markup,
      };
      messages.push(result);
      if (messages.length > 200) messages.shift();
    } else if (
      method === "editMessageText" ||
      method === "editMessageReplyMarkup"
    ) {
      const message = messages.find((m) => m.message_id === data.message_id);
      if (!message)
        return json(res, 200, {
          ok: false,
          error_code: 400,
          description: "Message not found",
        });
      if (method === "editMessageText") message.text = data.text;
      message.reply_markup = data.reply_markup;
      result = message;
    } else if (method === "answerCallbackQuery")
      toast = data.text || "Action received";
    else if (method !== "setMyCommands")
      return json(res, 200, {
        ok: false,
        error_code: 400,
        description: "Unsupported simulated method",
      });
    return json(res, 200, { ok: true, result });
  } catch {
    json(res, 400, {
      ok: false,
      error_code: 400,
      description: "Invalid local simulator request",
    });
  }
});
server.listen(8898, "127.0.0.1", () =>
  console.log("Local Telegram simulator: http://127.0.0.1:8898"),
);
