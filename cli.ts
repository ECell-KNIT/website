import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { z } from "zod";
import { pool, atomic, sql, one, rows } from "./lib/db";
import { roles, privileges, sections, base32, email, digest, check, Problem, limit } from "./lib/core";
import { config } from "./lib/security";
import { enroll } from "./lib/auth";
import { backup, restore } from "./lib/backup";
import { cleanup, purge, sweep, demo, deleteStudent } from "./lib/maintenance";
async function ask(prompt: string, secret = false) {
  if (secret) {
    check(
      process.stdin.isTTY && process.stdout.isTTY,
      "Use a private interactive terminal.",
    );
  }

  const output = secret
    ? new Writable({
        write(_chunk, _encoding, callback) {
          callback();
        },
      })
    : process.stdout;

  const rl = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });

  try {
    process.stdout.write(prompt);
    return (await rl.question("")).trim();
  } finally {
    rl.close();
    if (secret) process.stdout.write("\n");
  }
}
async function main() {
  const [op, arg, role, ...rest] = process.argv.slice(2);
  if (op === "doctor") {
    const { doctor } = await import("./lib/doctor");
    if (!(await doctor())) process.exitCode = 1;
    return;
  }
  // The owner-only email binding uses no signing or encryption key.
  if (op === "admin-email-otp") check(process.env.DATABASE_URL, "Set the intended database owner URL.");
  else config();
  const flag = (s: string) => process.argv.includes("--" + s);
  const option = (s: string) => (flag(s) ? process.argv[process.argv.indexOf("--" + s) + 1] : undefined);
  const dir = option("to") || process.env.BACKUP_DIR || "./backups";
  const dry = flag("dry-run");
  switch (op) {
    case "delete-student": {
      const address = email.parse(arg);
      check(!role || (role === "--dry-run" && !rest.length), "Use delete-student <email> [--dry-run].");
      if (!dry)
        check((await ask("Retype the student email to delete permanently: ")) === address, "Cancelled.");
      return [dry ? "Would delete" : "Deleted", await deleteStudent(address, dry)];
    }
    case "backup":
      return backup(dir, flag("keep") ? Number(option("keep")) : undefined);
    case "restore":
      return restore(
        z.string().min(1).parse(arg),
        await ask("Stop app and worker. Type RESTORE to replace database and media: "),
        dir,
      );
    case "cleanup-images":
      return [dry ? "Would remove" : "Removed", await cleanup(dry)];
    case "backfill-thumbnails":
      return ["Repaired", await cleanup(false, true)];
    case "purge":
      return [
        dry ? "Would purge" : "Purged",
        await purge(flag("days") ? Number(option("days")) : limit("RETENTION_DAYS", 180), dry),
      ];
    case "maintenance":
      await sweep();
      return [
        "Purged",
        await purge(limit("RETENTION_DAYS", 180)),
        "orphan files removed",
        await cleanup(),
      ];
    case "demo":
      await demo(flag("force"));
      return "Demo only seeds an empty database. No login created.";
  }
  const user = z
    .string()
    .regex(/^[a-zA-Z0-9_.-]{1,60}$/)
    .toLowerCase()
    .parse(arg);
  if (op === "admin-email-otp") {
    check(role && !rest.length, "Use admin-email-otp <username> <email|off>.");
    const address = role === "off" ? null : email.parse(role);
    check(
      (await ask(
        address
          ? "Enable email OTP for " + user + " (" + address + ") and revoke current sessions? Type CONFIRM: "
          : "Disable email OTP for " + user + " and revoke current sessions? Type CONFIRM: ",
      )) === "CONFIRM",
      "Cancelled.",
    );
    await atomic(async () => {
      const admin = await one<{ id: string }>(
        sql`update admins set email_otp=${address} where username=${user}
          and (${address === null} or (active and device is not null)) returning id`,
      );
      check(admin, "An active account with an authenticator is required to enable email OTP.");
      await rows(sql`delete from challenges where email in (
        select 'admin-email:' || token from sessions where staff=${admin.id}
      )`);
      await rows(sql`delete from sessions where staff=${admin.id}`);
    });
    return address
      ? "Email OTP enabled. Current sessions revoked."
      : "Email OTP disabled. Current sessions revoked.";
  }
  if (op === "enroll-totp") {
    const a = await one<{ device: string }>(
      sql`select device from admins where username=${user} and active`,
    );
    check(
      a && (!a.device || flag("replace")),
      "An active account is required. Use --replace for recovery.",
    );
    const secret = randomBytes(20);
    check(process.stdout.isTTY, "Use a private terminal.");
    console.log("Time-based SHA-1, 6 digits, 30 seconds. Private setup key", base32(secret));
    const code = await ask("Current code: ", true);
    await atomic(() => enroll(user, secret, code, flag("replace")));
    return "Enrolled. Wait for the next code before signing in.";
  }
  if (op === "create-admin" || op === "password") {
    const pass = await ask("New password: ", true);
    check(
      pass.length >= 14 &&
        pass.length <= 256 &&
        /[a-z]/i.test(pass) &&
        /[^a-z]/i.test(pass) &&
        !pass.toLowerCase().includes(user) &&
        !/(password|qwerty|123456|letmein)/i.test(pass) &&
        pass === (await ask("Repeat password: ", true)),
      "Use a unique 14–256 character passphrase with letters and other characters. Avoid your username and common passwords.",
    );
    const hash = await digest(pass);
    if (op === "create-admin") {
      check(Object.hasOwn(roles, role), "Choose director, editor, reviewer or gate.");
      await rows(sql`insert into admins(username,password,role) values(${user},${hash},${role})`);
      return "Created. Enrol the authenticator next.";
    }
    await atomic(async () => {
      check(await one(sql`update admins set password=${hash} where username=${user} returning id`));
      await rows(sql`delete from sessions where staff=(select id from admins where username=${user})`);
    });
    return "Updated and signed out.";
  }
  await atomic(async () => {
    if (op === "disable")
      check(await one(sql`update admins set active=false where username=${user} returning id`));
    else if (op === "grant") {
      check(
        Object.hasOwn(sections, role) &&
          rest.every((p) => privileges.includes(p)) &&
          (!rest.length || rest.includes("view")),
        "Check the section and permissions. Include view.",
      );
      check(
        await one(
          sql`update admins set grants=grants||${JSON.stringify({ [role]: rest })}::jsonb where username=${user} returning id`,
        ),
      );
    } else throw new Problem("Unknown command. See README.");
    await rows(sql`delete from sessions where staff=(select id from admins where username=${user})`);
  });
  return "Account updated.";
}
try {
  const result = await main();
  if (result !== undefined) console.log(result);
} catch (e) {
  console.error(
    e instanceof Problem
      ? e.message
      : "Command failed. Check inputs, service status, credentials and private paths.",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
