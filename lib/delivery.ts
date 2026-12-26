import { resendEnabled } from "./provider";
import { sendResend } from "./resend";
import { setTimeout as pause } from "node:timers/promises";
import { logFailure } from "./log";
import nodemailer from "nodemailer";
import { mailAttachments, validRegistrationMail } from "./mail-attachments";
import { sql, rows, one } from "./db";
import { limit, open } from "./core";
import type { Letter } from "./mail";
import { adminEmailKey, attempt } from "./auth";
const smtp = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === "1",
  requireTLS: process.env.SMTP_SECURE !== "1" && process.env.SMTP_PLAIN !== "1",
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
    : undefined,
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 15000,
  disableFileAccess: true,
  disableUrlAccess: true,
});
// Probe the same TLS and authentication settings as the worker, without sending mail.
export const verifySmtp = () => smtp.verify();
export async function deliver(l: Letter, job?: string) {
  if (resendEnabled()) return sendResend(l, job);
  return deliverSmtp(l);
}
export async function deliverSmtp(l: Letter) {
  await smtp.sendMail({
    from: process.env.SMTP_FROM,
    to: l.to,
    subject: l.subject,
    text: l.body,
    headers: l.unsubscribe
      ? {
          "List-Unsubscribe": "<" + l.unsubscribe + ">",
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : undefined,
    attachments: await mailAttachments(l),
  });
}
// A crashed worker cannot run the catch block. Retire exhausted leases in the claim itself.
export async function work(send = deliver) {
  const j = await one<{
    id: string;
    payload: string;
    attempts: number;
    state: string;
    created: Date;
    category: string;
  }>(sql`update jobs set
    state=case when attempts>=6 then 'Failed' else 'Sending' end,
    failure=case when attempts>=6 then 'Delivery attempts exhausted.' else failure end,
    attempts=case when attempts>=6 then attempts else attempts+1 end,
    available=now()+interval '3 minutes'
 where id=(select id from jobs where state in ('Queued','Sending') and available<=now() order by case category when 'Council sign-in' then 0 when 'Student sign-in' then 1 when 'Newsletter' then 3 else 2 end,available,id for update skip locked limit 1) returning *`);
  if (!j) return false;
  if (j.state === "Failed") {
    logFailure("delivery_exhausted");
    return true;
  }
  try {
    const l: Letter = JSON.parse(open(j.payload));
    // Never send an abandoned, expired, consumed, superseded or revoked admin code.
    const adminChallenge = l.adminEmailChallenge;
    const adminCancelled =
      j.category === "Council sign-in" &&
      (!adminChallenge ||
        !(await one(sql`select 1 from challenges c join sessions s on s.token=${adminChallenge.session}
          join admins a on a.id=s.staff
          where c.email=${adminEmailKey(adminChallenge.session)} and c.token=${adminChallenge.proof}
          and c.expires>clock_timestamp() and s.expires>clock_timestamp() and s.kind='pending'
          and a.active and a.device is not null and a.email_otp=${l.to}`)));
    const cancelled =
      adminCancelled ||
      !(await validRegistrationMail(l)) ||
      (l.subscriber &&
        !(await one(sql`select id from subscribers where id=${l.subscriber} and confirmed`))) ||
      (j.category === "Student sign-in" && Date.now() - Number(j.created) > 900000);
    if (
      !cancelled &&
      l.subscriber &&
      !(await attempt("newsletter-sends", limit("NEWS_PER_MINUTE", 30), 60))
    ) {
      await rows(
        sql`update jobs set state='Queued',attempts=attempts-1,available=now()+interval '60 seconds' where id=${j.id} and state='Sending' and attempts=${j.attempts}`,
      );
      return true;
    }
    if (!cancelled) await send(l, String(j.id) + ":" + j.payload);
    await rows(
      sql`update jobs set state=${cancelled ? "Skipped" : "Sent"},payload=null,failure=null where id=${j.id} and state='Sending' and attempts=${j.attempts}`,
    );
  } catch {
    const failed = j.attempts >= 6;
    if (failed) logFailure("delivery_exhausted");
    await rows(
      sql`update jobs set state=${failed ? "Failed" : "Queued"},failure='Delivery failed. Check mail settings.',available=now()+${15 * 2 ** j.attempts}*interval '1 second' where id=${j.id} and state='Sending' and attempts=${j.attempts}`,
    );
  }
  return true;
}

// Claim only a bounded number of jobs. A scheduled pass retries abandoned leases.
export async function drain(max = 8) {
  const until = Date.now() + 20000;
  let count = 0;
  while (count < max && Date.now() < until && (await work())) {
    count++;
    if (resendEnabled() && count < max) await pause(550);
  }
  return count;
}
