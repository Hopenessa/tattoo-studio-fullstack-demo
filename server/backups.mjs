import { backup, DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  rename,
  readdir,
  unlink,
  copyFile,
  link,
} from "node:fs/promises";
import { resolve, join, dirname } from "node:path";

export function checkBackup(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const integrity = db.prepare("PRAGMA integrity_check").all();
    if (integrity.length !== 1 || Object.values(integrity[0])[0] !== "ok")
      throw new Error("Backup integrity check failed.");
    if (db.prepare("PRAGMA foreign_key_check").all().length)
      throw new Error("Backup contains broken references.");
    for (const table of [
      "requests",
      "slots",
      "reservations",
      "settings",
      "sessions",
      "approvals",
      "recovery_codes",
      "telegram_actions",
    ])
      db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get();
  } finally {
    db.close();
  }
}

async function privateFile(path) {
  const file = await open(path, "wx", 0o600);
  await file.close();
}

function standaloneSnapshot(path) {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE;");
  } finally {
    db.close();
  }
}

async function removeTemporary(path) {
  for (const name of [path, path + "-wal", path + "-shm"])
    await unlink(name).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
}

async function prune(directory, pattern, keep) {
  const entries = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  for (const name of entries.slice(keep)) await unlink(join(directory, name));
}

export function createBackups(db, directory = "server/data/backups") {
  const root = resolve(directory);
  let pending;
  async function save(now = new Date()) {
    const hourly = join(root, "hourly"),
      daily = join(root, "daily");
    await mkdir(hourly, { recursive: true, mode: 0o700 });
    await mkdir(daily, { recursive: true, mode: 0o700 });
    const stamp = now.toISOString().replaceAll(":", "-");
    const path = join(hourly, `studio-${stamp}-${randomUUID()}.sqlite`);
    const temp = path + ".partial";
    await privateFile(temp);
    try {
      await backup(db, temp);
      standaloneSnapshot(temp);
      checkBackup(temp);
      await rename(temp, path);
      const dayPath = join(
        daily,
        `studio-${now.toISOString().slice(0, 10)}.sqlite`,
      );
      const dailyTemp = dayPath + "." + randomUUID() + ".partial";
      try {
        await privateFile(dailyTemp);
        await copyFile(path, dailyTemp);
        try {
          await link(dailyTemp, dayPath);
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
        }
      } finally {
        await unlink(dailyTemp).catch((error) => {
          if (error.code !== "ENOENT") throw error;
        });
      }
      await prune(
        hourly,
        /^studio-\d{4}-\d{2}-\d{2}T[\d.-]+Z-[a-f0-9-]{36}\.sqlite$/,
        48,
      );
      await prune(daily, /^studio-\d{4}-\d{2}-\d{2}\.sqlite$/, 30);
      return path;
    } finally {
      await removeTemporary(temp);
    }
  }
  return {
    run(now) {
      if (!pending)
        pending = save(now).finally(() => {
          pending = undefined;
        });
      return pending;
    },
    start(
      onError = () =>
        console.error("Database backup failed. Check storage and permissions."),
    ) {
      const run = () => {
        void this.run().catch(onError);
      };
      run();
      const timer = setInterval(run, 60 * 60 * 1000);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}

export async function restoreBackup(source, destination) {
  const target = resolve(destination);
  if (resolve(source) === target)
    throw new Error("Restore to a new file, not over the backup.");
  checkBackup(source);
  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  const temp = target + "." + randomUUID() + ".partial";
  await privateFile(temp);
  try {
    const input = new DatabaseSync(source, { readOnly: true });
    try {
      await backup(input, temp);
    } finally {
      input.close();
    }
    const restored = new DatabaseSync(temp);
    try {
      restored.exec(
        "DELETE FROM sessions; DELETE FROM approvals; DELETE FROM telegram_actions;",
      );
      const wizard = restored
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='telegram_wizards'",
        )
        .get();
      if (wizard) restored.exec("DELETE FROM telegram_wizards;");
    } finally {
      restored.close();
    }
    standaloneSnapshot(temp);
    checkBackup(temp);
    await link(temp, target);
    return target;
  } finally {
    await removeTemporary(temp);
  }
}
