import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  writeFile,
  readdir,
  rm,
  utimes,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStore } from "./store.mjs";
import { createBackups } from "./backups.mjs";
import { runOffsite, expiredOffsiteNames } from "./offsite.mjs";

const recipient = "age1" + "a".repeat(58);
const remoteName = (date) =>
  `studio-${new Date(date).toISOString().replaceAll(":", "-")}.sqlite.age`;
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "studio-offsite-"));
  const store = createStore(":memory:");
  const sourceDirectory = join(directory, "backups", "hourly"),
    workDirectory = join(directory, "work");
  const source = await createBackups(
    store.db,
    join(directory, "backups"),
  ).run();
  const calls = [],
    uploaded = new Map();
  let failUpload = false,
    corruptDownload = false;
  const command = async (binary, args) => {
    calls.push({ binary, args });
    if (binary.endsWith("/age")) {
      await writeFile(
        args[args.indexOf("--output") + 1],
        Buffer.concat([
          Buffer.from("TEST-CIPHERTEXT:"),
          await readFile(args.at(-1)),
        ]),
      );
      return "";
    }
    if (args.includes("copyto")) {
      const i = args.indexOf("copyto"),
        from = args[i + 1],
        to = args[i + 2];
      if (from.startsWith("studio_drive:"))
        await writeFile(to, corruptDownload ? "corrupt" : uploaded.get(from));
      else {
        if (failUpload) throw new Error("private provider details");
        uploaded.set(to, await readFile(from));
      }
    }
    if (args.includes("lsjson"))
      return JSON.stringify([
        { Name: remoteName("2000-01-01T00:00:00Z"), IsDir: false },
        { Name: "personal-document.txt", IsDir: false },
      ]);
    return "";
  };
  return {
    source,
    calls,
    uploaded,
    run: (extra = {}) =>
      runOffsite({
        recipient,
        sourceDirectory,
        workDirectory,
        command,
        ...extra,
      }),
    workDirectory,
    failUpload: () => {
      failUpload = true;
    },
    corruptDownload: () => {
      corruptDownload = true;
    },
    close: async () => {
      store.db.close();
      assert.ok(directory.startsWith(join(tmpdir(), "studio-offsite-")));
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("offsite transfer encrypts, verifies downloaded bytes, prunes only owned names and removes temporary plaintext", async () => {
  const f = await fixture();
  try {
    const result = await f.run();
    assert.ok(result.file.endsWith(".sqlite.age"));
    assert.equal(f.uploaded.size, 1);
    const age = f.calls.find((c) => c.binary.endsWith("/age"));
    assert.equal(age.args[age.args.indexOf("--recipient") + 1], recipient);
    const deletes = f.calls.filter((c) => c.args.includes("deletefile"));
    assert.equal(deletes.length, 1);
    assert.ok(deletes[0].args.includes("--drive-use-trash=true"));
    assert.ok(deletes[0].args.some((a) => a.includes("2000-01-01")));
    assert.deepEqual(await readdir(f.workDirectory), []);
  } finally {
    await f.close();
  }
});

test("failed upload or incorrect round trip never prunes existing backups and cleans local temporary data", async () => {
  for (const mode of ["upload", "download"]) {
    const f = await fixture();
    try {
      if (mode === "upload") f.failUpload();
      else f.corruptDownload();
      await assert.rejects(f.run(), {
        code:
          mode === "upload"
            ? "OFFSITE_UPLOAD_FAILED"
            : "OFFSITE_VERIFY_DOWNLOAD_FAILED",
      });
      assert.equal(
        f.calls.some((c) => c.args.includes("deletefile")),
        false,
      );
      assert.deepEqual(await readdir(f.workDirectory), []);
    } finally {
      await f.close();
    }
  }
});

test("stale or oversized snapshots and invalid configuration fail before transmission", async () => {
  const f = await fixture();
  try {
    await assert.rejects(f.run({ recipient: "bad" }), {
      code: "INVALID_CONFIGURATION",
    });
    await assert.rejects(f.run({ maxBytes: 1 }), {
      code: "SNAPSHOT_SIZE_LIMIT",
    });
    const old = new Date(Date.now() - 3 * 3600000);
    await utimes(f.source, old, old);
    await assert.rejects(f.run(), { code: "STALE_SNAPSHOT" });
    assert.equal(f.calls.length, 0);
  } finally {
    await f.close();
  }
});

test("retention ignores unrelated names, directories, malformed timestamps and recent copies", () => {
  const now = Date.now(),
    old = remoteName(now - 31 * 86400000);
  assert.deepEqual(
    expiredOffsiteNames(
      [
        { Name: old, IsDir: false },
        { Name: remoteName(now), IsDir: false },
        { Name: "../" + old, IsDir: false },
        { Name: "customer.sqlite", IsDir: false },
        { Name: old, IsDir: true },
        { Name: "studio-2000-99-99T00-00-00.000Z.sqlite.age", IsDir: false },
      ],
      now,
    ),
    [old],
  );
});
