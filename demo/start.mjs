import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { seedDemo } from "./seed.mjs";
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
if (Number(process.versions.node.split(".")[0]) < 24)
  throw Error("Use Node.js 24 or newer.");
for (const port of [5194, 5195, 8897, 8898])
  await new Promise((ok, fail) => {
    const s = createServer();
    s.once("error", () =>
      fail(Error("Demo port " + port + " is occupied. Nothing was started.")),
    );
    s.listen(port, "127.0.0.1", () => s.close(ok));
  });
const database = seedDemo();
const env = {};
for (const key of [
  "SystemRoot",
  "WINDIR",
  "ComSpec",
  "PATH",
  "PATHEXT",
  "TEMP",
  "TMP",
  "USERPROFILE",
  "HOME",
  "LOCALAPPDATA",
  "APPDATA",
  "LANG",
])
  if (process.env[key]) env[key] = process.env[key];
Object.assign(env, {
  DEMO_MODE: "true",
  NODE_ENV: "development",
  DATABASE_PATH: database,
  BACKUP_DIR: resolve("server/data/backups"),
  ADMIN_USERNAME: "demo",
  ADMIN_PASSWORD: "demo-only-password-2026",
  API_PORT: "8897",
  TELEGRAM_BOT_TOKEN: "DEMO_LOCAL_ONLY",
  STUDIO_TIMEZONE: "America/Detroit",
  COOKIE_SECURE: "false",
  TRUST_PROXY_LOOPBACK: "false",
  ALLOWED_ORIGINS: "http://127.0.0.1:5194,http://127.0.0.1:5195",
  ADMIN_URL: "http://127.0.0.1:5195",
});
const children = [];
let closing = false;
function stop() {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill();
}
function run(args) {
  const child = spawn(process.execPath, args, {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    windowsHide: true,
  });
  children.push(child);
  child.once("exit", (code) => {
    if (!closing) {
      process.exitCode = code || 0;
      stop();
    }
  });
  return child;
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
run(["demo/telegram-simulator.mjs"]);
// Check readiness before the API starts long polling.
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch("http://127.0.0.1:8898/state");
    if (r.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
  if (i === 39) {
    stop();
    throw Error("Local Telegram simulator did not start.");
  }
}
run(["--import", "./demo/network-guard.mjs", "server/index.mjs"]);
run([
  "node_modules/vite/bin/vite.js",
  "--configLoader",
  "native",
  "--host",
  "127.0.0.1",
  "--port",
  "5194",
  "--strictPort",
]);
run([
  "node_modules/vite/bin/vite.js",
  "--config",
  "admin/vite.config.mjs",
  "--configLoader",
  "native",
]);
console.log(
  "\nLOCAL DEMO ONLY — no live services or credentials\nPortfolio: http://127.0.0.1:5194\nStudio Desk: http://127.0.0.1:5195\nTelegram simulator: http://127.0.0.1:8898\nUsername: demo | Password: demo-only-password-2026\nApprove logins in the local Telegram simulator. Ctrl+C stops this demo.\n",
);
