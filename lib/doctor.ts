import { readdir, statfs, lstat } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { one, rows, sql } from "./db";
import { defaultPattern, parseRoll, rollPattern } from "./identity";
import { config } from "./security";
import { limit } from "./core";
import { verifySmtp } from "./delivery";

// New installations may not yet have created either directory.
async function freeSpace(path: string) {
  let location = resolve(path);
  while (true) {
    try {
      const stats = await statfs(location);
      return stats.bavail * stats.bsize;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" || dirname(location) === location)
        throw error;
      location = dirname(location);
    }
  }
}

// Print only fixed labels and numeric observations. Exceptions may contain credentials.
export async function doctor() {
  let failed = false;
  async function probe(label: string, run: () => Promise<boolean | string>) {
    try {
      const result = await run();
      if (result) {
        console.log("PASS " + label + (typeof result === "string" ? " " + result : ""));
        return;
      }
    } catch {
      /* Continue so an operator sees every failing check in one run. */
    }
    console.log("FAIL " + label);
    failed = true;
  }
  const backups = process.env.BACKUP_DIR || "./backups";
  await probe("Environment", async () => {
    config();
    const url = new URL(process.env.DATABASE_URL!);
    for (const key of Object.keys(process.env).filter(
      (name) =>
        name.endsWith("_LIMIT") &&
        /^(RECRUITMENT_RATE|EMAIL|MAGIC|REDEEM|TRACK|REQUEST|REGISTER|CONNECT|REPORT|SUBSCRIBE|PASSWORD|OTP|IDEA|SCAN)_LIMIT$/.test(
          name,
        ),
    ))
      limit(key, 1);
    const port = Number(process.env.PORT || 3000);
    return (
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      !!url.pathname.slice(1) &&
      Number.isInteger(port) &&
      port > 0 &&
      port <= 65535 &&
      /^(0|1)$/.test(process.env.TRUST_PROXY || "0") &&
      !!process.env.SMTP_FROM
    );
  });
  await probe("Roll pattern and example", async () => {
    const example = process.env.ROLL_EXAMPLE || "25204";
    const configured = rollPattern();
    const standard = rollPattern(defaultPattern);
    return (
      !!parseRoll(example) &&
      [
        example,
        "25101",
        "25601",
        "25774",
        "258101",
        "258601",
        "258701",
        "25000",
        "K1234",
        "2512345",
      ].every((sample) => configured.test(sample) === !!parseRoll(sample, standard))
    );
  });
  await probe("Database", async () => !!(await one(sql`select 1`)));
  await probe("Migrations", async () => {
    const expected = (await readdir("migrations")).filter((file) => file.endsWith(".sql"));
    const applied = new Set(
      (await rows<{ name: string }>(sql`select name from migrations`)).map((row) => row.name),
    );
    return (
      expected.length > 0 &&
      applied.size === expected.length &&
      expected.every((file) => applied.has(file))
    );
  });
  await probe("SMTP", async () => !!process.env.SMTP_HOST && (await verifySmtp()));
  await probe("Disk space (minimum 100 MiB)", async () => {
    const free = Math.floor(
      Math.min(
        ...(await Promise.all([freeSpace(process.env.DATA_DIR || "./private"), freeSpace(backups)])),
      ) / 1048576,
    );
    return free >= 100 && free + " MiB available";
  });
  await probe("Backup age (maximum 36 hours)", async () => {
    const names = (await readdir(backups)).filter((name) => /^ecell-\d{8}T\d{9}Z\.knit$/.test(name));
    const files = await Promise.all(names.map((name) => lstat(join(backups, name))));
    const age =
      (Date.now() -
        Math.max(
          ...files.filter((file) => file.isFile() && file.size > 96).map((file) => file.mtimeMs),
        )) /
      3600000;
    return age >= 0 && age <= 36 && age.toFixed(1) + " hours";
  });
  return !failed;
}
