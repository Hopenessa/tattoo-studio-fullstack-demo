import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import {
  readdir,
  stat,
  mkdir,
  mkdtemp,
  copyFile,
  chmod,
  readFile,
  rm,
  realpath,
} from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { constants } from "node:fs";
import { checkBackup } from "./backups.mjs";

const execute = promisify(execFile);
const digestFile = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
const snapshotName =
  /^studio-\d{4}-\d{2}-\d{2}T[\d.-]+Z-[a-f0-9-]{36}\.sqlite$/;
const encryptedName =
  /^studio-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z)\.sqlite\.age$/;
const fail = (code) => {
  throw Object.assign(new Error(code), { code });
};

export function expiredOffsiteNames(entries, now, keepDays = 30) {
  return entries
    .filter((entry) => {
      if (entry.IsDir) return false;
      const match =
        typeof entry.Name === "string" && entry.Name.match(encryptedName);
      if (!match) return false;
      const timestamp = Date.parse(
        match[1].replace(/T(\d{2})-(\d{2})-(\d{2})/, "T$1:$2:$3"),
      );
      return (
        Number.isFinite(timestamp) && timestamp < now - keepDays * 86400000
      );
    })
    .map((entry) => entry.Name);
}

export async function backupCommand(binary, args) {
  try {
    const result = await execute(binary, args, {
      timeout: 120000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
    return result.stdout;
  } catch {
    fail("COMMAND_FAILED");
  }
}

export async function runOffsite({
  sourceDirectory = "/var/lib/demo-studio/backups/hourly",
  workDirectory = "/var/lib/demo-studio-offsite",
  configPath = "/var/lib/demo-studio-offsite/rclone.conf",
  recipient,
  remote = "studio_drive:daily",
  now = Date.now(),
  maxBytes = 32 * 1024 * 1024,
  command = backupCommand,
}) {
  if (
    !/^age1[0-9a-z]{58}$/.test(recipient || "") ||
    !/^studio_drive:[A-Za-z0-9_/-]+$/.test(remote)
  )
    fail("INVALID_CONFIGURATION");
  const entries = (await readdir(sourceDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && snapshotName.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  if (!entries.length) fail("NO_SNAPSHOT");
  const source = join(sourceDirectory, entries.at(-1));
  const info = await stat(source);
  if (now - info.mtimeMs > 2 * 3600000 || info.mtimeMs > now + 60000)
    fail("STALE_SNAPSHOT");
  if (info.size <= 0 || info.size > maxBytes) fail("SNAPSHOT_SIZE_LIMIT");
  await mkdir(workDirectory, { recursive: true, mode: 0o700 });
  const root = await realpath(resolve(workDirectory));
  const temporary = await mkdtemp(join(root, "transfer-"));
  const name = `studio-${new Date(now).toISOString().replaceAll(":", "-")}.sqlite.age`;
  const remoteFile = remote + "/" + name;
  const cloud = (args) =>
    command("/usr/local/bin/rclone", [
      "--config",
      configPath,
      "--contimeout",
      "15s",
      "--timeout",
      "60s",
      "--retries",
      "2",
      ...args,
    ]);
  let phase = "SOURCE_VALIDATION";
  try {
    const plain = join(temporary, "snapshot.sqlite"),
      encrypted = join(temporary, "snapshot.age"),
      verified = join(temporary, "verified.age");
    await copyFile(source, plain, constants.COPYFILE_EXCL);
    await chmod(plain, 0o600);
    checkBackup(plain);
    phase = "ENCRYPTION";
    await command("/usr/bin/age", [
      "--encrypt",
      "--recipient",
      recipient,
      "--output",
      encrypted,
      plain,
    ]);
    const hash = await digestFile(encrypted);
    phase = "UPLOAD";
    await cloud(["copyto", encrypted, remoteFile]);
    phase = "VERIFY_DOWNLOAD";
    await cloud(["copyto", remoteFile, verified]);
    if ((await digestFile(verified)) !== hash) fail("REMOTE_HASH_MISMATCH");
    phase = "RETENTION";
    const listing = JSON.parse(
      await cloud(["lsjson", remote, "--files-only", "--max-depth", "1"]),
    );
    if (!Array.isArray(listing)) fail("INVALID_REMOTE_LIST");
    for (const old of expiredOffsiteNames(listing, now))
      await cloud(["deletefile", remote + "/" + old, "--drive-use-trash=true"]);
    return {
      file: remoteFile,
      sha256: hash,
      bytes: (await stat(encrypted)).size,
      completed: new Date(now).toISOString(),
    };
  } catch {
    fail("OFFSITE_" + phase + "_FAILED");
  } finally {
    if (dirname(temporary) !== root) fail("UNSAFE_TEMPORARY_PATH");
    await rm(temporary, { recursive: true, force: true });
  }
}
