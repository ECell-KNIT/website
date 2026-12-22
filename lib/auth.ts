import { mailEnabled } from "./provider";
import { randomInt } from "node:crypto";
import { currentStudent, eligible, parseKnitEmail, parseRoll } from "./identity";
import { sql, one, rows, lock, type Admin, type Student } from "./db";
import {
  check,
  sign,
  token,
  roles,
  open,
  seal,
  verifyOtp,
  digest,
  same,
  limit,
  email,
  text,
} from "./core";
import { cookie } from "./security";
import { z } from "zod";
import { mail } from "./mail";
export type Identity = { admin?: Admin; student?: Student; pending?: Admin };

// An explicit section grant overrides the role defaults. Viewing is always required.
export function can(admin: Admin | undefined, kind: string, permission = "view") {
  if (!admin?.active || !admin.device) return false;
  if (kind === "analytics")
    return (
      admin.role === "director" &&
      permission === "view" &&
      (!admin.grants.analytics || admin.grants.analytics.includes("view"))
    );
  if (kind === "students" && admin.role !== "director") return false;
  const grants = admin.grants[kind] ?? roles[admin.role]?.[kind] ?? roles[admin.role]?.["*"] ?? [];
  return grants.includes("view") && grants.includes(permission);
}

// Resolve fresh permissions and academic year. Lock both rows before mutations.
export async function who(value: string, write = false): Promise<Identity> {
  if (!value) return {};
  const key = sign("session:" + value);
  const sessionRow = await one<{ kind: string; student: string; staff: string }>(
    sql`select * from sessions where token=${key} and expires>clock_timestamp() ${write ? sql`for update` : sql``}`,
  );
  if (!sessionRow) return {};
  const mutex = write ? sql`for update` : sql``;
  if (sessionRow.student) {
    const student = await one<Student>(
      sql`select * from students where id=${sessionRow.student} ${mutex}`,
    );
    return { student: student && currentStudent(student) };
  }
  const admin = await one<Admin>(
    sql`select * from admins where id=${sessionRow.staff} and active and device is not null ${mutex}`,
  );
  return sessionRow.kind === "admin" ? { admin: admin } : { pending: admin };
}

// Rotate opaque session keys and store only keyed digests.
export async function session(sessionId: string, kind: string, id?: string) {
  await rows(sql`delete from sessions where token=${sign("session:" + sessionId)}`);
  const value = id ? token() : "";
  if (id)
    await rows(
      sql`insert into sessions values(${sign("session:" + value)},${kind},${kind === "student" ? null : id},${kind === "student" ? id : null},clock_timestamp()+${kind === "pending" ? 300 : 14400}*interval '1 second')`,
    );
  return cookie("sid", value);
}

// Atomically reset or increment a fixed window without storing the raw identifier.
export async function attempt(scope: string, max: number, seconds = 600) {
  const result =
    await one(sql`insert into buckets values(${sign(scope)},1,now()+${seconds}*interval '1 second')
 on conflict(key) do update set n=case when buckets.expires<=now() then 1 else buckets.n+1 end,
 expires=case when buckets.expires<=now() then excluded.expires else buckets.expires end
 where buckets.n<${max} or buckets.expires<=now() returning n`);
  return !!result;
}

// Confirm the authenticator before replacing a device and invalidating sessions.
export async function enroll(username: string, secret: Buffer, code: string, replace: boolean) {
  const admin = await one<Admin>(
    sql`select * from admins where username=${username} and active for update`,
  );
  check(admin && (!admin.device || replace), "Check username or use --replace.");
  const step = verifyOtp(secret, code, -1);
  check(step, "Invalid code. No changes saved.");
  await rows(
    sql`update admins set device=${seal(secret.toString("hex"))},last_step=${step} where id=${admin.id}`,
  );
  await rows(sql`delete from sessions where staff=${admin.id}`);
}
// Twelve uniform choices from 31 symbols give over 59 bits before formatting.
const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function phoneCode() {
  return Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join("");
}
// Charge the narrow bucket first. Repeated attempts there cannot drain the shared ceiling.
async function codeBudget(address: string, ip: string, redeeming: boolean) {
  const key = (redeeming ? "redeem-email:" : "email:") + address;
  const personal = redeeming ? 12 : limit("EMAIL_LIMIT", 4);
  return (
    (await attempt(key + ":" + ip, personal, 900)) &&
    (await attempt("ceiling:" + key, redeeming ? 60 : personal * 5, 900))
  );
}
export type Outcome = { to: string; cookie?: string; error?: number; note?: string };

// Keep password, pending TOTP and student email challenges separate.
export async function login(
  action: string,
  fields: Record<string, string>,
  identity: Identity,
  sessionId: string,
  ip: string,
): Promise<Outcome> {
  const next = async (to: string, kind: string, id?: string) => ({
    to,
    cookie: await session(sessionId, kind, id),
  });
  if (action === "logout")
    return next(identity.student && fields.destination === "council" ? "/admin" : "/", "logout");
  if (action === "password" || action === "otp") {
    const pending = action === "otp";
    const name = pending
      ? identity.pending?.username
      : z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_.-]{1,60}$/)
          .toLowerCase()
          .parse(fields.username);
    check(name);
    const key = sign("login:" + ip + ":" + name);
    await lock(key);
    if (await one(sql`select key from buckets where key=${key} and expires>now() and n>=5`))
      return { to: "/admin", error: 429 };
    const admin = await one<Admin>(
      sql`select * from admins where username=${name} and active for update`,
    );
    if (!pending) {
      const hash = await digest(text(256).parse(fields.password), admin?.password.split(".")[0]);
      if (admin?.device && same(hash, admin.password)) return next("/admin/verify", "pending", admin.id);
    } else if (admin?.device && admin.id === identity.pending?.id) {
      if (!(await attempt("otp:" + admin.id, 8, 900))) return { to: "/admin", error: 429 };
      const step = verifyOtp(
        Buffer.from(open(admin.device), "hex"),
        text(32, 0).parse(fields.code),
        Number(admin.last_step),
      );
      if (step) {
        await rows(sql`update admins set last_step=${step} where id=${admin.id}`);
        await rows(sql`delete from buckets where key in (${key},${sign("otp:" + admin.id)})`);
        return next("/admin", "admin", admin.id);
      }
    }
    const failure = await one<{ n: number }>(
      sql`insert into buckets values(${key},1,now()+interval '15 minutes') on conflict(key) do update set n=case when buckets.expires<=now() then 1 else buckets.n+1 end,expires=excluded.expires returning n`,
    );
    return {
      to: pending ? "/admin/verify" : "/admin",
      error: failure!.n >= 5 ? 429 : 403,
      note: "Sign-in failed. Check your credentials and use a fresh code.",
    };
  }
  const address = email.safeParse(fields.email);
  const problem = { to: "/signin/code", error: 403, note: "Sign-in failed. Check the email and code." };
  if (!address.success) return action === "magic" ? { to: "/signin/code" } : problem;
  const recipient = address.data;
  if (action === "magic") {
    const code = phoneCode();
    if ((await codeBudget(recipient, ip, false)) && eligible(recipient) && mailEnabled()) {
      await rows(
        sql`insert into challenges values(${recipient},${sign(recipient + ":" + code)},now()+interval '15 minutes')`,
      );
      await mail(
        recipient,
        "Student sign-in",
        "Your single-use code is " +
          code.match(/.{4}/g)!.join("-") +
          ". It expires in 15 minutes. If you did not request this, ignore this email.",
      );
    }
    return { to: "/signin/code" };
  }
  check(action === "redeem");
  if (!(await codeBudget(recipient, ip, true))) return { to: "/signin/code", error: 429 };
  if (!eligible(recipient)) return problem;
  const entered = text(64, 0).parse(fields.code || "");
  const code = entered.replace(/[\s-]/g, "").toUpperCase();
  // Honor already issued case-sensitive codes for their original 15-minute lifetime.
  const digestCode = sign(recipient + ":" + code);
  const original = sign(recipient + ":" + entered);
  const ok = await one(
    sql`delete from challenges where email=${recipient} and token in (${digestCode},${original}) and expires>clock_timestamp() returning email`,
  );
  if (!ok) return problem;
  const roll = parseKnitEmail(recipient);
  let student: Student | undefined;
  if (roll) {
    // Serialize competing email aliases before relying on the unique roll constraint.
    await lock("roll:" + roll);
    if (await one(sql`select id from students where roll=${roll} and email<>${recipient}`))
      return problem;
    const identity = parseRoll(roll)!;
    student = await one<Student>(sql`insert into students(email,roll,program,branch)
      values(${recipient},${roll},${identity.program},${identity.branch})
      on conflict(email) do update set roll=excluded.roll,program=excluded.program,branch=excluded.branch,year=null returning *`);
  } else {
    student = await one<Student>(
      sql`insert into students(email) values(${recipient}) on conflict(email) do update set email=excluded.email returning *`,
    );
  }
  return next(
    student!.roll && student!.name ? "/dashboard" : "/dashboard/profile",
    "student",
    student!.id,
  );
}
// Count even rejected submissions outside the write transaction. Only a live session
// can partition a campus IP budget. The mutation still rechecks identity under lock.
export async function submissionAllowed(action: string, ip: string, sid: string, max: number) {
  const personal = [
    "privacy",
    "squad",
    "pitch",
    "apply",
    "register",
    "request",
    "connect",
    "report",
  ].includes(action);
  const student = personal && sid ? (await who(sid)).student : undefined;
  return attempt("attempt:" + action + ":" + ip + (student ? ":" + student.id : ""), max);
}
