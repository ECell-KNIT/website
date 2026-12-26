import { cookies } from "next/headers";
import { can, who } from "../../../lib/auth";
import { get, one, sql } from "../../../lib/db";
import { plain, id, local } from "../../../lib/core";
import { loadPrivateMedia } from "../../../lib/media";
import { renderCertificate } from "../../../lib/certificate";

function pdfResponse(bytes: Buffer, preview = false) {
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": preview ? 'inline; filename="certificate-preview.pdf"' : 'attachment; filename="certificate.pdf"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  }});
}
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const key = (await params).id;
  if (!id.safeParse(key).success) return plain(404);
  const { student: u, admin } = await who((await cookies()).get("sid")?.value || "");
  const query = new URL(req.url).searchParams;
  if (query.has("deck")) {
    if (!can(admin, "attendance", "export")) return plain(404);
    const deck = await one<{content: Buffer; ext: string}>(sql`
      select f.content,r.d->>'presentation' ext from registration_decks f
      join records r on r.id=f.record_id where r.kind in ('attendance','rosters') and r.id=${key}`);
    if (!deck || !["ppt","pptx"].includes(deck.ext)) return plain(404);
    return new Response(new Uint8Array(deck.content), { headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename=slides-" + key + "." + deck.ext,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    }});
  }
  if (query.has("certificate-preview") || query.has("certificate-background")) {
    if (admin?.role !== "director" || !can(admin, "events", "edit")) return plain(404);
    const event = await get("events", key);
    if (!event) return plain(404);
    if (query.has("certificate-background")) {
      const image = event.d.certificateTemplate && await loadPrivateMedia(event.d.certificateTemplate);
      if (!image) return plain(404);
      return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
    }
    return pdfResponse(await renderCertificate({
      name: "Sample Participant", title: event.d.title, checked: local(),
      certificate: "00000000000000000000000000000000",
    }, event.d), true);
  }
  const row = u ? await get("attendance", key) : null;
  if (!row || row.owner !== u?.id || !row.d.certificate || row.d.status !== "Attended" || !row.parent)
    return plain(404);
  const event = await get("events", row.parent);
  if (!event) return plain(404);
  return pdfResponse(await renderCertificate(row.d, event.d));
}
