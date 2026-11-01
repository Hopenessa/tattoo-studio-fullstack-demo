import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "./store.mjs";
import { digest } from "./security.mjs";
import { acceptOwnerTransfer } from "./owner-transfer.mjs";

test("owner handover is targeted, expiring and one-use; old access is revoked only on acceptance", () => {
  const store = createStore(":memory:");
  try {
    const now = Date.now(),
      secret = "a".repeat(40);
    store.setSetting("telegram_owner", "111");
    store.setSetting(
      "telegram_transfer",
      JSON.stringify({
        hash: digest(secret),
        expires: now + 600000,
        username: "demo_owner",
        previousOwner: "111",
      }),
    );
    store.db.prepare("INSERT INTO recovery_codes VALUES('old-hash')").run();
    store.db
      .prepare(
        "INSERT INTO sessions VALUES('old','Old','','','2026-01-01','2026-01-01',?)",
      )
      .run(now + 1000000);
    const message = {
      text: "/start transfer_" + secret,
      chat: { id: 222, type: "private" },
      from: { id: 222, username: "demo_owner", first_name: "Demo owner" },
    };
    assert.equal(
      acceptOwnerTransfer(
        store,
        { ...message, from: { ...message.from, username: "someone_else" } },
        now,
      ),
      false,
    );
    assert.equal(acceptOwnerTransfer(store, message, now + 600001), false);
    assert.equal(store.getSetting("telegram_owner"), "111");
    assert.equal(
      store.db.prepare("SELECT count(*) n FROM sessions").get().n,
      1,
    );
    assert.equal(
      acceptOwnerTransfer(
        store,
        { ...message, chat: { id: 222, type: "group" } },
        now,
      ),
      false,
    );
    assert.equal(acceptOwnerTransfer(store, message, now), true);
    assert.equal(store.getSetting("telegram_owner"), "222");
    assert.equal(
      store.db.prepare("SELECT count(*) n FROM sessions").get().n,
      0,
    );
    assert.equal(
      store.db.prepare("SELECT count(*) n FROM recovery_codes").get().n,
      0,
    );
    assert.equal(acceptOwnerTransfer(store, message, now), false);
    assert.equal(
      store.db.prepare("SELECT count(*) n FROM telegram_outbox").get().n,
      1,
    );
  } finally {
    store.db.close();
  }
});
