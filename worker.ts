import { setTimeout as sleep } from "node:timers/promises";
import { pool } from "./lib/db";
import { work } from "./lib/delivery";
import { config } from "./lib/security";
config();
const guard = await pool.connect();
await guard.query("select pg_advisory_lock_shared(948111)");
guard.on("error", () => process.exit(1));
for (;;) {
  try {
    if (!process.env.SMTP_HOST || !(await work())) await sleep(2000);
  } catch {
    console.error("Mail worker unavailable");
    await sleep(5000);
  }
}
