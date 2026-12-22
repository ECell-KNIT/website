import QRCode from "qrcode";
import type { Letter } from "./mail";
import { sign } from "./core";

export async function sendResend(letter: Letter, job?: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!key || !from) throw Error("Missing Resend configuration");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      "User-Agent": "KNIT-Mail/1.0",
      ...(job ? { "Idempotency-Key": "knit-" + sign("outbox:" + job) } : {}),
    },
    body: JSON.stringify({
      from,
      to: [letter.to],
      subject: letter.subject,
      text: letter.body,
      headers: letter.unsubscribe
        ? {
            "List-Unsubscribe": "<" + letter.unsubscribe + ">",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          }
        : undefined,
      attachments: letter.ticket
        ? [
            {
              filename: "ticket.png",
              content: (await QRCode.toBuffer(letter.ticket)).toString("base64"),
            },
          ]
        : undefined,
    }),
  });
  if (!response.ok || !(await response.json())?.id) throw Error("Mail provider rejected delivery");
}
