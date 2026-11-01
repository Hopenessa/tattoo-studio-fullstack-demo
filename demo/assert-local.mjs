import { resolve, sep } from "node:path";
if (process.env.DEMO_MODE !== "true" || process.env.NODE_ENV === "production")
  throw Error("This repository is a local demo, not a production deployment.");
if (process.env.DEMO_TEST_RUN !== "true") {
  if (process.env.TELEGRAM_BOT_TOKEN !== "DEMO_LOCAL_ONLY")
    throw Error("Real Telegram credentials are not accepted by the demo.");
  for (const name of [
    "TURNSTILE_SECRET_KEY",
    "TURNSTILE_SITE_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "OFFSITE_AGE_RECIPIENT",
  ])
    if (process.env[name])
      throw Error("Do not supply external credentials to this demo.");
  const expected = resolve("server/data/demo.sqlite");
  if (resolve(process.env.DATABASE_PATH || "") !== expected)
    throw Error("Demo database must use its own generated local path.");
}
