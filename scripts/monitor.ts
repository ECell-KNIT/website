import { execFile } from "node:child_process";
import { readFile, rename, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { deliverSmtp as deliver } from "../lib/delivery";
import { email } from "../lib/core";
import { driveFresh, notification, serviceFailures } from "../lib/monitor";

async function run() {
  const to = email.parse(process.env.ALERT_TO);
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM || process.env.SMTP_PLAIN === "1")
    throw Error("Configure TLS mail");
  const dir = resolve(".monitor");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const state = resolve(dir, process.argv.includes("--drive-only") ? "drive" : "status");
  const previous = await readFile(state, "utf8").catch((error) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const failures: string[] = [];
  const driveOnly = process.argv.includes("--drive-only");
  if (!driveOnly) {
    try {
      const { stdout } = await promisify(execFile)(
        "docker",
        ["compose", "ps", "--all", "--format", "json"],
        { timeout: 15000 },
      );
      failures.push(...serviceFailures(stdout));
    } catch {
      failures.push("Compose unavailable");
    }
  }
  if (driveOnly || process.env.MONITOR_DRIVE === "1") {
    const time = process.env.BACKUP_DIR
      ? await readFile(resolve(process.env.BACKUP_DIR, ".drive-verified"), "utf8").catch(() => "")
      : "";
    if (!driveFresh(Number(time))) failures.push("Drive verification overdue");
  }
  const current = failures.join(", ");
  const body = notification(previous, current);
  if (body) {
    await deliver({ to, subject: "E-Cell KNIT service status", body });
    await writeFile(state + ".tmp", current, { mode: 0o600 });
    await rename(state + ".tmp", state);
  }
  if (current) {
    console.error("Unhealthy:", current);
    process.exitCode = 1;
  }
}
run().catch(() => {
  console.error("Status check or alert delivery failed. Check settings, SMTP and state permissions.");
  process.exitCode = 2;
});
