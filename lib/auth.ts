import { deviceLabel, rememberedSeconds, rotationDue } from "./student-sessions";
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
export type Identity = { admin?: Admin; student?: Student; pending?: Admin; rotate?: boolean };

// Only an enrolled, active account may use its owner-assigned email.
export function adminEmailAddress(admin?: Admin) {
  if (!admin?.active || !admin.device || !mailEnabled()) return undefined;
  const address = email.safeParse(admin.email_otp);
  return address.success ? address.data : undefined;
}

// Reuse the expiry/cleanup machinery, but never use the student email namespace.
// The key contains only the HMAC of a password-authenticated pending session.
export const adminEmailKey = (sessionToken: string) => "admin-email:" + sessionToken;
function adminEmailDigest(sessionToken: string, admin: Admin, address: string, code: string) {
  return sign(JSON.stringify(["admin-email-otp", sessionToken, admin.id, address, code]));
}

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
  const sessionRow = await one<{ kind: string; student: string; staff: string; due: boolean }>(
    sql`select kind, student, staff, (${rotationDue}) as due from sessions where token=${key} and expires>clock_timestamp() ${write ? sql`for update` : sql``}`,
  );
  if (!sessionRow) return {};
  const mutex = write ? sql`for update` : sql``;
  if (sessionRow.student) {
    const student = await one<Student>(
      sql`select * from students where id=${sessionRow.student} ${mutex}`,
    );
    return { student: student && currentStudent(student), rotate: sessionRow.due || undefined };
  }
  const admin = await one<Admin>(
    sql`select * from admins where id=${sessionRow.staff} and active and device is not null ${mutex}`,
  );
  return sessionRow.kind === "admin" ? { admin: admin } : { pending: admin };
}

// Rotate opaque session keys and store only keyed digests.
export async function session(
  sessionId: string,
  kind: string,
  id?: string,
  options: { remember?: boolean; agent?: string } = {},
) {
  await rows(sql`delete from sessions where token=${sign("session:" + sessionId)}`);
  const value = id ? token() : "";
  const remember = kind === "student" && options.remember === true;
  const seconds = remember ? rememberedSeconds : kind === "pending" ? 300 : 14400;
  if (id) {
    const label = kind === "student" ? deviceLabel(options.agent || "") : "Browser";
    await rows(sql`
      insert into sessions(token, kind, staff, student, expires, remembered, device_label)
      values(${sign("session:" + value)}, ${kind}, ${kind === "student" ? null : id},
        ${kind === "student" ? id : null}, clock_timestamp()+${seconds}*interval '1 second',
        ${remember}, ${label})`);
  }
  return cookie("sid", value, remember ? seconds : undefined);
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
  agent = "",
): Promise<Outcome> {
  const next = async (to: string, kind: string, id?: string) => ({
    to,
    cookie: await session(sessionId, kind, id, {
      remember: action === "redeem" && fields.remember === "yes",
      agent,
    }),
  });
  if (action === "logout")
    return next(identity.student && fields.destination === "council" ? "/admin" : "/", "logout");
  if (["password", "otp", "admin_email_send", "admin_email_verify"].includes(action)) {
    const pending = action !== "password";
    const emailMethod = action === "admin_email_send" || action === "admin_email_verify";
    const verifyPath = emailMethod ? "/admin/verify/email" : "/admin/verify";
    const name = pending
      ? identity.pending?.username
      : z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_.-]{1,60}$/)
          .toLowerCase()
          .parse(fields.username);
    if (!name) return { to: "/admin", error: 403 };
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
      const sessionToken = sign("session:" + sessionId);
      const challengeKey = adminEmailKey(sessionToken);
      // Recheck the actual pending session. A stale or revoked session cannot send/redeem.
      const current = await one<{ expires: Date }>(
        sql`select expires from sessions where token=${sessionToken} and staff=${admin.id} and kind='pending' and expires>clock_timestamp()`,
      );
      if (!current) return { to: "/admin", error: 403 };
      const address = emailMethod ? adminEmailAddress(admin) : undefined;
      if (emailMethod && !address) return { to: "/admin/verify", error: 403 };
      if (action === "admin_email_send" && address) {
        if (Number(current.expires) - Date.now() < 20000)
          return { to: "/admin", error: 403, note: "Verification session is ending. Start over." };
        // Separate send and shared second-factor verification ceilings.
        if (
          !(await attempt("admin-email-cooldown:" + admin.id, 1, 45)) ||
          !(await attempt("admin-email-send:" + admin.id, 3, 900))
        )
          return {
            to: verifyPath,
            error: 429,
            note: "Wait before requesting another code, or use your authenticator.",
          };
        const previous = await one<{ token: string }>(sql`select token from challenges where email=${challengeKey}`);
        let code: string, proof: string;
        do {
          code = String(randomInt(1000000)).padStart(6, "0");
          proof = adminEmailDigest(sessionToken, admin, address, code);
        } while (proof === previous?.token);
        await rows(sql`delete from challenges where email=${challengeKey}`);
        check(
          await one(sql`insert into challenges(email,token,expires)
            select ${challengeKey},${proof},least(expires,clock_timestamp()+interval '5 minutes')
            from sessions where token=${sessionToken} and expires>clock_timestamp() returning email`),
          "Verification session expired. Start over.",
        );
        await mail(
          address,
          "Council sign-in",
          "Your single-use council sign-in code is " +
            code +
            ". It expires when the password verification session expires (at most five minutes). Never share this code. If you did not request it, ignore this email and contact the council.",
          { adminEmailChallenge: { session: sessionToken, proof } },
        );
        return { to: verifyPath + "?sent=1" };
      }
      if (!(await attempt("otp:" + admin.id, 8, 900))) return { to: verifyPath, error: 429 };
      let verified = false;
      if (action === "admin_email_verify" && address) {
        const code = text(32, 0).parse(fields.code || "");
        if (/^\d{6}$/.test(code)) {
          const proof = adminEmailDigest(sessionToken, admin, address, code);
          verified = !!(await one(
            sql`delete from challenges where email=${challengeKey} and token=${proof}
              and expires>clock_timestamp() and exists(
                select 1 from sessions where token=${sessionToken} and staff=${admin.id}
                  and kind='pending' and expires>clock_timestamp()
              ) returning email`,
          ));
        }
      } else if (action === "otp") {
        const step = verifyOtp(
          Buffer.from(open(admin.device), "hex"),
          text(32, 0).parse(fields.code),
          Number(admin.last_step),
        );
        if (step) {
          await rows(sql`update admins set last_step=${step} where id=${admin.id}`);
          verified = true;
        }
      }
      if (verified) {
        await rows(sql`delete from challenges where email=${challengeKey}`);
        await rows(sql`delete from buckets where key in (${key},${sign("otp:" + admin.id)})`);
        return next("/admin", "admin", admin.id);
      }
    }
    const failure = await one<{ n: number }>(
      sql`insert into buckets values(${key},1,now()+interval '15 minutes') on conflict(key) do update set n=case when buckets.expires<=now() then 1 else buckets.n+1 end,expires=excluded.expires returning n`,
    );
    return {
      to: pending ? verifyPath : "/admin",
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
