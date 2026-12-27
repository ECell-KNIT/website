import { renderEntryPass } from "./entry-pass";
import QRCode from "qrcode";
import { issuedCertificate, renderCertificate } from "./certificate";
import { get } from "./db";
import { id, sign } from "./core";
import type { Letter } from "./mail";

export async function validRegistrationMail(letter: Letter) {
  if (letter.certificate) {
    const { id: key, code } = letter.certificate;
    return Boolean(id.safeParse(key).success && await issuedCertificate(key, code, letter.to));
  }
  if (!letter.ticket) return true;
  const [key] = letter.ticket.split(".");
  if (!id.safeParse(key).success) return false;
  const row = await get("attendance", key);
  return !!(row && row.d.email === letter.to
    && ["Confirmed", "Attended"].includes(row.d.status)
    && letter.ticket === key + "." + sign("ticket:" + key + ":" + row.d.ticket));
}

export async function mailAttachments(letter: Letter): Promise<{ filename: string; content: Buffer }[] | undefined> {
  if (letter.certificate) {
    const issued = await issuedCertificate(letter.certificate.id, letter.certificate.code, letter.to);
    if (!issued) throw Error("Certificate no longer valid");
    return [{ filename: "certificate.pdf", content: await renderCertificate(issued.row.d, issued.event.d) }];
  }
  if (letter.ticket) return [{ filename: "ticket.png", content: letter.pass
    ? await renderEntryPass(letter.ticket, letter.pass)
    : await QRCode.toBuffer(letter.ticket) }];
}
