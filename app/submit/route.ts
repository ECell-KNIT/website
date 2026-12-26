import { rotateRemembered, revokeDevice } from "../../lib/student-sessions";
import { after } from "next/server";
import { functionsMode, mailEnabled } from "../../lib/provider";
import { drain } from "../../lib/delivery";
export const maxDuration = 60;
import { checkConsent, purposeFor } from "../../lib/consent";
import { settings } from "../../lib/catalog";
import { logFailure } from "../../lib/log";
import { cookies } from "next/headers";
import { z } from "zod";
import { check, checkForm, limit, origin, plain, Problem, sign, text } from "../../lib/core";
import { who, login, submissionAllowed, type Outcome } from "../../lib/auth";
import { sql, atomic, one, type Data, type Item } from "../../lib/db";
import { submitIdea } from "../../lib/submission";
import { studentAction, newsletter } from "../../lib/student";
import { manage } from "../../lib/manage";
import { retryLink } from "../../lib/retry";
import { cookie } from "../../lib/security";
const rates: Record<string, number> = {
  scan: 900,
  squad: 25,
  pitch: 12,
  idea: 120,
  speaker: 12,
  apply: 600,
  magic: 1200,
  redeem: 2400,
  track: 300,
  subscribe: 600,
  request: 40,
  connect: 100,
  report: 30,
  register: 300,
  password: 100,
  otp: 100,
  admin_email_send: 30,
  admin_email_verify: 100,
};

// Rotate browser state after authentication and keep form errors uncached.
function finish(result: Outcome | Response, retry: () => string) {
  if (result instanceof Response) return result;
  if (result.error) {
    const response = plain(result.error, result.note, retry());
    if (result.error === 429) response.headers.set("Retry-After", "900");
    return response;
  }
  const headers = new Headers({ Location: result.to, "Cache-Control": "private, no-store" });
  if (result.cookie) {
    headers.append("Set-Cookie", result.cookie);
    headers.append("Set-Cookie", cookie("seed"));
  }
  return new Response(null, { status: 303, headers });
}

// Validate browser origin, action signatures and limits before consuming the receipt.
export async function POST(request: Request) {
  let retry = () => "/";
  try {
    check(request.headers.get("origin") === origin(), "Reload the form and try again.");
    const jar = await cookies();
    const seed = jar.get("seed")?.value || "";
    const sessionId = jar.get("sid")?.value || "";
    const form = await request.formData();
    const fields: Data = Object.create(null);
    for (const [name, value] of form) {
      z.string().max(80).parse(name);
      if (typeof value === "string")
        fields[name] = z.string().max(120000).parse(value.replace(/\r\n?/g, "\n"));
    }
    check(fields._csrf && fields._op, "Reload the form and try again.");
    const operation = z
      .string()
      .max(300)
      .regex(/^[A-Za-z0-9_:-]+$/)
      .parse(fields._op);
    checkForm(seed, operation, text(180).parse(fields._csrf));
    retry = () => fields._back || "/";
    const parts = operation.split(":");
    const [action] = parts;
    const ip = request.headers.get("x-visitor") || "local";
    if (
      action === "apply" &&
      !(await one(
        sql`select id from records where kind='rounds' and id::text=${parts[1]} and d->>'state'='Active' and (d->>'starts')::timestamp<=now() at time zone 'Asia/Kolkata' and (d->>'ends')::timestamp>now() at time zone 'Asia/Kolkata'`,
      ))
    )
      return plain(409, "Applications are closed.", "/recruitment");
    const scope = action === "admin" ? parts[1] : action;
    if (
      scope !== "logout" &&
      !(await submissionAllowed(
        scope,
        ip,
        sessionId,
        limit(
          action === "apply" ? "RECRUITMENT_RATE_LIMIT" : scope.toUpperCase() + "_LIMIT",
          rates[scope] || 300,
        ),
      ))
    )
      return plain(429, undefined, retry());
    check(!fields.website);
    const outcome = await atomic(async () => {
      const receipt =
        ["export", "event-export"].includes(parts[1]) ||
        (await one(
          sql`insert into receipts values(${sign(fields._csrf)},now()+interval '4 hours') on conflict do nothing returning token`,
        ));
      check(receipt, "This form was already submitted. Reload before continuing.", 409);
      retry = () => retryLink(fields._back || "/", seed, sessionId, operation, form);
      const identity = await who(sessionId, true);
      const student = identity.student;
      if (purposeFor(operation)) {
        const version = checkConsent(operation, form, (await settings()).privacy.notice);
        // Public submissions must not link a browser to a student account by default.
        const owner = action === "magic" || action === "subscribe" ? null : (student?.id ?? null);
        await one(
          sql`insert into consent_events(student,purpose,notice_version) values(${owner},${action},${version})`,
        );
      }
      if (
        [
          "password",
          "otp",
          "admin_email_send",
          "admin_email_verify",
          "logout",
          "magic",
          "redeem",
        ].includes(action)
      )
        return login(action, fields, identity, sessionId, ip, request.headers.get("user-agent") || "");
      if (action === "admin") {
        check(identity.admin);
        return manage(identity.admin, parts, fields, form);
      }
      if (action === "idea" || action === "speaker") {
        const speaker = action === "speaker";
        const code = await submitIdea(fields, student, speaker);
        return plain(
          200,
          (speaker ? "Speaker proposal received. " : "Idea received. Thanks for sharing it with the council. ") +
            "Save this tracking code now. It is shown once. " +
            code,
          "/ideas/track",
        );
      }
      if (action === "track") {
        const idea = await one<Item & { event: Data }>(
          sql`select r.*,e.d event from records r left join records e on e.id=r.parent where r.kind='ideas' and r.d->>'tracking'=${sign("idea:" + text(100).parse(fields.code))}`,
        );
        if (!idea) return plain(404, "Tracking code not found.", "/ideas/track");
        const event = idea.event?.published === "yes" ? idea.event : null;
        return plain(
          200,
          [idea.d.status, idea.d.note, event?.title].filter(Boolean).join(" · "),
          event ? "/events/" + event.slug : "/ideas",
        );
      }
      if (["subscribe", "confirm", "remove"].includes(action))
        return plain(200, await newsletter(parts, fields), "/blog");
      check(student);
      if (operation === "rotate") {
        const replacement = await rotateRemembered(sessionId);
        const headers = new Headers({ "Cache-Control": "private, no-store" });
        if (replacement) headers.set("Set-Cookie", replacement);
        return new Response(null, { status: 204, headers });
      }
      if (action === "revoke") {
        const removed = await revokeDevice(student.id, sessionId, z.uuid().parse(parts[1]));
        check(removed, "Session unavailable. Reload your dashboard and try again.", 409);
        return { to: "/dashboard#devices" };
      }
      return { to: await studentAction(parts, fields, student, form) };
    });
    if (functionsMode() && mailEnabled()) {
      after(async () => {
        try {
          await drain();
        } catch {
          logFailure("worker_cycle_failed");
        }
      });
    }
    return finish(outcome, retry);
  } catch (error) {
    if (error instanceof Problem) return plain(error.status, error.message, retry());
    if (error instanceof z.ZodError)
      return plain(
        400,
        "Check required fields, format and length. Continue to correct your entry.",
        retry(),
      );
    const code = (error as { cause?: { code: string } })?.cause?.code;
    if (code === "23505")
      return plain(
        409,
        "This entry already exists. Check the roll number, round, registration or page address.",
        retry(),
      );
    if (code === "23503") return plain(409, "Another entry still depends on this record.", retry());
    logFailure("submit_failed");
    return plain(500);
  }
}
