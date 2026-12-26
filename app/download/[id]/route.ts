import { cookies } from "next/headers";
import { can, who } from "../../../lib/auth";
import { get, one, sql } from "../../../lib/db";
import { plain, id, origin, ist } from "../../../lib/core";
import { PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import QRCode from "qrcode";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const key = (await params).id;
  const {student: u, admin} = await who((await cookies()).get("sid")?.value || "");
  if (new URL(_req.url).searchParams.has("deck")) {
    if (!can(admin, "attendance", "export") || !id.safeParse(key).success) return plain(404);
    const deck = await one<{content: Buffer; ext: string}>(sql`
      select f.content,r.d->>'presentation' ext from registration_decks f
      join records r on r.id=f.record_id where r.kind='attendance' and r.id=${key}`);
    if (!deck || !["ppt","pptx"].includes(deck.ext)) return plain(404);
    return new Response(new Uint8Array(deck.content), { headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename=slides-" + key + "." + deck.ext,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    }});
  }
  const row = u && id.safeParse(key).success ? await get("attendance", key) : null;
  if (!row || row.owner !== u?.id || !row.d.certificate || row.d.status !== "Attended")
    return plain(404);
  const d = row.d,
    doc = await PDFDocument.create(),
    page = doc.addPage([840, 594]);
  const url = origin() + "/verify/" + d.certificate;
  page.drawRectangle({ x: 0, y: 0, width: 840, height: 594, color: rgb(0.035, 0.04, 0.04) });
  page.drawRectangle({
    x: 20,
    y: 20,
    width: 800,
    height: 554,
    borderWidth: 1,
    borderColor: rgb(1, 0.95, 0.26),
  });
  async function line(value: string, y: number, size: number, accent = false) {
    const escaped = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const bytes = await sharp({
      text: {
        text: '<span foreground="' + (accent ? "#fff342" : "white") + '">' + escaped + "</span>",
        font: "sans " + size * 2,
        rgba: true,
      },
    })
      .png()
      .toBuffer();
    const img = await doc.embedPng(bytes),
      w = Math.min(740, img.width / 2);
    page.drawImage(img, { x: 420 - w / 2, y, width: w, height: (w * img.height) / img.width });
  }
  await line("E-CELL  /  KNIT SULTANPUR", 516, 16, true);
  await line("Certificate of participation", 434, 40);
  await line("This certifies that", 384, 16);
  await line(d.name, 308, 38, true);
  await line("attended " + d.title, 251, 24);
  await line("Check-in · " + ist(d.checked), 215, 14);
  page.drawImage(await doc.embedPng(await QRCode.toBuffer(url)), {
    x: 369,
    y: 84,
    width: 102,
    height: 102,
  });
  await line(url, 50, 12);
  return new Response(new Uint8Array(await doc.save()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "attachment; filename=certificate.pdf",
      "Cache-Control": "private, no-store",
    },
  });
}
