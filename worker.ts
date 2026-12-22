import { mailEnabled } from "./lib/provider";
import { logFailure } from "./lib/log";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFile } from "node:fs/promises";
import { pool } from "./lib/db";
import { work } from "./lib/delivery";
import { config } from "./lib/security";
config();
const guard = await pool.connect();
await guard.query("select pg_advisory_lock_shared(948111)");
guard.on("error", () => {
  logFailure("guard_lost");
  process.exit(1);
});
const heartbeat = process.env.WORKER_HEARTBEAT;
let nextBeat = 0;
for (;;) {
  try {
    const busy = mailEnabled() && (await work());
    if (heartbeat && Date.now() >= nextBeat) {
      await guard.query("select 1");
      await writeFile(heartbeat, "ok", { mode: 0o600 });
      nextBeat = Date.now() + 10000;
    }
    if (!busy) await sleep(2000);
  } catch {
    logFailure("worker_cycle_failed");
    await sleep(5000);
  }
}
