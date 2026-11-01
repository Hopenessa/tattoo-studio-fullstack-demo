import { createStore } from "../server/store.mjs";
import { hashPassword } from "../server/security.mjs";
import { mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
export function seedDemo() {
  mkdirSync("server/data", { recursive: true });
  const path = resolve("server/data/demo.sqlite");
  if (existsSync(path)) return path;
  const store = createStore(path);
  try {
    store.setSetting("password", hashPassword("demo-only-password-2026"));
    store.setSetting("telegram_owner", "424242");
    store.setSetting("telegram_owner_name", "Demo owner");
    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    tomorrow.setUTCHours(17, 0, 0, 0);
    const base = tomorrow.getTime();
    const iso = (day, hour) =>
      new Date(base + day * 86400000 + hour * 3600000).toISOString();
    const slots = [];
    for (let day = 0; day < 7; day++)
      for (const hour of [0, 4])
        slots.push(store.saveSlot(null, iso(day, hour), iso(day, hour + 2)));
    const sample = (name) => ({
      kind: "session",
      name,
      idea: "Fictional example: botanical linework. No real client information.",
      placement: "Forearm",
      size: "12 cm",
      design: "custom",
      method: "phone",
      contact: "+12025550101",
    });
    const a = store.create({ ...sample("Alex Example"), slotId: slots[0] });
    store.update(a, {
      notes: "Demo notes: discuss the reference and placement.",
    });
    const b = store.create({ ...sample("Casey Sample"), slotId: slots[1] });
    store.update(b, { status: "confirmed" });
    const c = store.create({ ...sample("Taylor Demo"), slotId: slots[2] });
    store.update(c, { status: "cancelled" });
    const d = store.create({ ...sample("Morgan Example"), slotId: slots[3] });
    store.update(d, { status: "completed" });
    store.db
      .prepare("UPDATE slots SET start=?,end=? WHERE id=?")
      .run(iso(-2, 0), iso(-2, 2), slots[3]);
    const consultation = store.create({
      ...sample("Jordan Sample"),
      kind: "consultation",
      placement: "",
      size: "",
      design: "unsure",
    });
    store.update(consultation, {
      notes: "Fictional consultation, awaiting discussion.",
    });
    const closed = store.create({
      ...sample("Riley Demo"),
      kind: "consultation",
      placement: "",
      size: "",
    });
    store.update(closed, { status: "completed" });
    // Seed fixtures are already represented in the UI; do not replay historical notices on startup.
    store.db.exec("DELETE FROM telegram_outbox; DELETE FROM booking_audit;");
  } finally {
    store.db.close();
  }
  return path;
}
