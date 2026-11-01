import { createStore } from "../server/store.mjs";
import {
  retentionCandidates,
  purgeExpiredClients,
} from "../server/retention.mjs";

const store = createStore(
  process.env.DATABASE_PATH || "server/data/booking.sqlite",
);
try {
  if (process.argv[2] === "purge") {
    console.log(JSON.stringify({ deleted: purgeExpiredClients(store.db) }));
  } else {
    console.log(
      JSON.stringify({
        eligible: retentionCandidates(store.db).length,
        policy:
          "Completed sessions: 12 calendar months; cancelled bookings and closed consultations: 90 days. Active requests are retained.",
      }),
    );
  }
} finally {
  store.db.close();
}
