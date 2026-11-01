import { DatabaseSync } from "node:sqlite";
import {
  createBackups,
  checkBackup,
  restoreBackup,
} from "../server/backups.mjs";

const [command, source, destination] = process.argv.slice(2);
try {
  if (command === "create") {
    const db = new DatabaseSync(
      process.env.DATABASE_PATH || "server/data/booking.sqlite",
      { readOnly: true },
    );
    try {
      console.log(
        "Verified backup saved:",
        await createBackups(db, process.env.BACKUP_DIR).run(),
      );
    } finally {
      db.close();
    }
  } else if (command === "verify" && source) {
    checkBackup(source);
    console.log("Backup integrity and references verified.");
  } else if (command === "restore" && source && destination) {
    console.log(
      "Restored to a NEW file:",
      await restoreBackup(source, destination),
    );
    console.log(
      "The active database was not replaced. Stop the API before switching DATABASE_PATH. All restored browser sessions were signed out.",
    );
  } else {
    throw new Error(
      "Usage: create | verify <backup> | restore <backup> <new-file>",
    );
  }
} catch (error) {
  console.error("Backup operation failed:", error.message);
  process.exitCode = 1;
}
