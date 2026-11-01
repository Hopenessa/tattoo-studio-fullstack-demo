const HOUR = 3600000;

export function assessHealth(sample, now = Date.now()) {
  const stale = (value, age) =>
    !Number.isFinite(Date.parse(value)) || now - Date.parse(value) > age;
  return {
    api: !sample.api,
    bot: stale(sample.poll, 3 * 60000),
    localBackup: stale(sample.backup, 3 * HOUR),
    driveBackup:
      sample.drive?.ok !== true || stale(sample.drive?.completed, 30 * HOUR),
    disk: sample.freeBytes < 2 * 1024 ** 3 || sample.freeRatio < 0.1,
    inodes: sample.freeInodeRatio < 0.1,
    database: !sample.database,
    delivery: sample.deliveryFailed === true,
  };
}

export const healthLabels = {
  api: "The booking API is not responding. Studio Desk and booking may be unavailable.",
  bot: "The Telegram bot has not completed a successful update poll for over 3 minutes. Bot buttons and approvals may be unavailable.",
  localBackup:
    "No recent local database backup was found (expected within 3 hours).",
  driveBackup:
    "Google Drive backups are failing or the last verified upload is over 30 hours old.",
  disk: "Server disk space is low: less than 2 GiB or 10% remains.",
  inodes: "Server filesystem has less than 10% of its file entries available.",
  database: "The monitoring process could not read the booking database.",
  delivery:
    "The bot has notifications that failed at least three delivery attempts. Client and security notifications may be delayed.",
};

export async function notifyHealth(health, state, send, now = Date.now()) {
  const next = { ...state };
  for (const [key, failed] of Object.entries(health)) {
    const previous = state[key] || { failed: false, notified: false };
    if (failed) {
      if (!previous.notified) {
        await send(
          `Studio alert: ${healthLabels[key]}\nPlease check the server logs.\n${new Date(now).toISOString()}`,
        );
      }
      next[key] = { failed: true, notified: true };
    } else {
      if (previous.notified)
        await send(
          `Studio recovery: ${key === "bot" ? "Telegram bot" : key === "api" ? "Booking API" : key === "localBackup" ? "Local backups" : key === "driveBackup" ? "Google Drive backups" : key === "database" ? "Database access" : key === "disk" ? "Disk space" : key === "delivery" ? "Notification delivery" : "Filesystem file capacity"} is healthy again.\n${new Date(now).toISOString()}`,
        );
      next[key] = { failed: false, notified: false };
    }
  }
  return next;
}
