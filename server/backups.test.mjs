import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createStore } from "./store.mjs";
import { createBackups, checkBackup, restoreBackup } from "./backups.mjs";

test("live WAL backup restores bookings and settings, removes access tokens and refuses overwrite", async () => {
  const dir = await mkdtemp(join(tmpdir(), "studio-backups-"));
  const store = createStore(join(dir, "source.sqlite"));
  try {
    store.setSetting("example", "preserved");
    const slotId = store.saveSlot(
      null,
      new Date(Date.now() + 86400000).toISOString(),
      new Date(Date.now() + 90000000).toISOString(),
    );
    const id = store.create({
      kind: "session",
      slotId,
      name: "Test",
      idea: "Flowers",
      placement: "Arm",
      size: "10 cm",
      design: "custom",
      method: "instagram",
      contact: "@test",
    });
    store.db
      .prepare("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)")
      .run("token", "test", "browser", "ip", "now", "now", Date.now() + 10000);
    const copies = createBackups(store.db, join(dir, "copies"));
    const [path, same] = await Promise.all([copies.run(), copies.run()]);
    assert.equal(path, same);
    checkBackup(path);
    store.update(id, { status: "cancelled" });
    const restoredPath = await restoreBackup(
      path,
      join(dir, "restored.sqlite"),
    );
    const restored = new DatabaseSync(restoredPath);
    try {
      assert.equal(
        restored.prepare("SELECT status FROM requests WHERE id=?").get(id)
          .status,
        "pending",
      );
      assert.equal(
        restored.prepare("SELECT count(*) AS n FROM reservations").get().n,
        1,
      );
      assert.equal(
        restored.prepare("SELECT count(*) AS n FROM sessions").get().n,
        0,
      );
      assert.equal(
        restored.prepare("SELECT value FROM settings WHERE key='example'").get()
          .value,
        "preserved",
      );
    } finally {
      restored.close();
    }
    await assert.rejects(restoreBackup(path, restoredPath), { code: "EEXIST" });
    assert.equal(store.overview().requests[0].status, "cancelled");
    assert.ok(!(await readdir(dir)).some((name) => name.includes(".partial")));
    const bytes = await readFile(path);
    await assert.rejects(restoreBackup(path, path));
    assert.deepEqual(await readFile(path), bytes);
    const invalid = join(dir, "invalid.sqlite");
    await writeFile(invalid, "broken");
    await assert.rejects(
      restoreBackup(invalid, join(dir, "bad-target.sqlite")),
    );
  } finally {
    store.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("retention keeps 48 recent snapshots and 30 daily snapshots without touching unrelated files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "studio-retention-"));
  const store = createStore(":memory:");
  try {
    const copies = createBackups(store.db, dir);
    await copies.run(new Date("2026-01-01T12:00:00Z"));
    await writeFile(join(dir, "hourly", "keep-me.txt"), "unrelated");
    for (let i = 1; i <= 50; i++)
      await copies.run(
        new Date(Date.parse("2026-01-01T12:00:00Z") + i * 86400000),
      );
    const hourly = await readdir(join(dir, "hourly"));
    assert.equal(hourly.filter((name) => name.endsWith(".sqlite")).length, 48);
    assert.ok(hourly.includes("keep-me.txt"));
    assert.equal((await readdir(join(dir, "daily"))).length, 30);
    assert.ok(!hourly.some((name) => name.includes(".partial")));
  } finally {
    store.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
