import { digest } from "./security.mjs";

export function acceptOwnerTransfer(store, message, now = Date.now()) {
  const secret = message.text?.match(
    /^\/start(?:@\w+)? transfer_([a-f0-9]{40})$/,
  )?.[1];
  if (
    !secret ||
    message.chat?.type !== "private" ||
    String(message.chat.id) !== String(message.from?.id)
  )
    return false;
  return store.transaction(() => {
    const pending = JSON.parse(store.getSetting("telegram_transfer") || "null");
    if (
      !pending ||
      pending.expires <= now ||
      pending.hash !== digest(secret) ||
      pending.previousOwner !== store.getSetting("telegram_owner") ||
      pending.username !== String(message.from.username || "").toLowerCase()
    )
      return false;
    store.setSetting("telegram_owner", String(message.from.id));
    store.setSetting("telegram_owner_name", message.from.first_name || "Demo owner");
    store.setSetting("telegram_transfer", "null");
    store.setSetting("telegram_pair", "null");
    store.db.exec(
      "DELETE FROM sessions; DELETE FROM approvals; DELETE FROM recovery_codes; DELETE FROM telegram_actions; DELETE FROM telegram_cards;",
    );
    if (
      store.db
        .prepare("SELECT 1 FROM sqlite_master WHERE name='telegram_wizards'")
        .get()
    )
      store.db.exec("DELETE FROM telegram_wizards");
    store.enqueue("security", null, {
      text: "Studio Desk is now connected to your Telegram account. Previous browser sessions and recovery codes were revoked. Sign in at https://admin.studio.example.test, set your own password and generate new recovery codes in Telegram & security. Use /menu to view your schedule.",
    });
    return true;
  });
}
