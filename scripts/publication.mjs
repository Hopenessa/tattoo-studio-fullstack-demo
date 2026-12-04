import {
  readdir,
  readFile,
  mkdir,
  copyFile,
  writeFile,
  lstat,
} from "node:fs/promises";
import { resolve, join, extname } from "node:path";
import { createHash } from "node:crypto";
const source = process.cwd();
const mode = process.argv[2] || "audit";
const folders = ["src", "admin", "server", "scripts", "public", "demo"];
const rootFiles = [
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.mjs",
  "index.html",
  ".gitignore",
  ".env.example",
  "README.md",
  "SECURITY.md",
  "PUBLICATION_REVIEW.md",
];
const skipped = new Set([
  "node_modules",
  "data",
  "dist",
  "dist-admin",
  ".prerender",
  ".git",
  "publication",
  ".vite-admin",
  ".vite",
]);
const allowedExt = new Set([
  ".ts",
  ".tsx",
  ".mjs",
  ".json",
  ".html",
  ".css",
  ".svg",
  ".webp",
  ".png",
  ".ico",
  ".txt",
  ".webmanifest",
]);
async function walk(dir) {
  let output = [];
  for (const e of await readdir(join(source, dir), { withFileTypes: true })) {
    const name = join(dir, e.name);
    // src/data contains the public fixture catalog, not the runtime database.
    const demoCatalogDir = name === join("src", "data");
    if (skipped.has(e.name) && !demoCatalogDir) continue;
    if (dir === join("src", "data") && e.name !== "portfolio.ts") continue;
    if (e.isSymbolicLink()) throw Error("Symlink not allowed: " + name);
    if (e.isDirectory()) output.push(...(await walk(name)));
    else if (e.isFile() && allowedExt.has(extname(e.name))) output.push(name);
  }
  return output;
}
let names = [];
for (const dir of folders) names.push(...(await walk(dir)));
for (const file of rootFiles) {
  try {
    if ((await lstat(join(source, file))).isFile()) names.push(file);
  } catch {}
}
const forbidden = [
  [/\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/, "Telegram credential"],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "private key"],
  [/AGE-SECRET-KEY-[A-Z0-9]{30,}/, "age private key"],
  [/GOCSPX-[A-Za-z0-9_-]{15,}/, "Google client secret"],
  [/1\/\/[A-Za-z0-9_-]{30,}/, "Google refresh token"],
  [/ya29\.[A-Za-z0-9_-]{20,}/, "Google access token"],
];
const errors = [];
let bytes = 0;
const entries = [];
for (const name of names) {
  const content = await readFile(join(source, name));
  bytes += content.length;
  if (![".webp", ".png", ".ico"].includes(extname(name))) {
    const text = content.toString("utf8");
    for (const [pattern, label] of forbidden)
      if (pattern.test(text) && name !== join("scripts", "publication.mjs"))
        errors.push(name + ": " + label);
  }
  if (/(?:^|[\\/])\.env(?:$|\.)/.test(name) && name !== ".env.example")
    errors.push(name + ": environment file");
  if (/\.(sqlite.*|db|age|pem|key|log|dump|sql)$/i.test(name))
    errors.push(name + ": runtime/private file");
  entries.push({
    path: name.replaceAll("\\", "/"),
    bytes: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
  });
}
if (errors.length) {
  for (const error of errors) console.error(error);
  throw Error("Publication scan failed. No secret values were printed.");
}
if (mode === "package") {
  const target = resolve(source, "publication");
  if (
    !target.startsWith(resolve(source) + "\\") &&
    !target.startsWith(resolve(source) + "/")
  )
    throw Error("Unsafe package path");
  await mkdir(target);
  for (const name of names) {
    await mkdir(resolve(target, name, ".."), { recursive: true });
    await copyFile(join(source, name), join(target, name));
  }
  await writeFile(
    join(target, "PUBLICATION_MANIFEST.json"),
    JSON.stringify(
      {
        scope: "Allowlisted demo source and public assets only",
        files: entries,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Prepared local publication folder. No upload, commit or deployment was performed.",
  );
} else if (mode !== "audit") throw Error("Use audit or package");
console.log(
  JSON.stringify({
    result: "PASS",
    files: names.length,
    bytes,
    gitHistoryIncluded: false,
    runtimeDataIncluded: false,
    note: "Pattern scanning reduces risk but cannot prove absence of every possible secret.",
  }),
);
