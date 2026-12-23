import { createHash } from "node:crypto";
import { same, Problem } from "../../../lib/core";
import { atomic, one, rows, sql, update } from "../../../lib/db";
import { checkReadablePdf } from "../../../lib/pdf-upload";
import { queuedPdf } from "../../../lib/provider";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (status: number) => new Response(null, { status, headers });
const access = (req: Request) => queuedPdf() &&
  same(req.headers.get("authorization") || "", "Bearer " + process.env.PDF_SCAN_SECRET);
const digest = (b: Buffer) => createHash("sha256").update(b).digest("hex");

export async function GET(req: Request) {
  if (!access(req)) return reply(404);
  const row = await one<{ name: string; data: string }>(sql`
    select m.name,encode(m.content,'base64') as data from media_files m
    join records r on r.kind='resources' and r.d->>'pendingPdf'=m.name
    order by m.stored_at,m.name limit 1`);
  if (!row) return reply(204);
  return new Response(new Uint8Array(Buffer.from(row.data, "base64")), {
    headers: { ...headers, "Content-Type": "application/octet-stream", "X-Scan-File": row.name },
  });
}

export async function POST(req: Request) {
  if (!access(req)) return reply(404);
  const name = req.headers.get("x-scan-file") || "";
  const verdict = req.headers.get("x-scan-result");
  const hash = req.headers.get("x-scan-sha256") || "";
  if (!/^[a-f0-9]{32}[.]pdf$/.test(name) || !/^[a-f0-9]{64}$/.test(hash) ||
      (verdict !== "clean" && verdict !== "reject")) return reply(400);
  return atomic(async () => {
    const item = await one(sql`select * from records where kind='resources' and d->>'pendingPdf'=${name} for update`);
    if (!item) return reply(409);
    const file = await one<{ data: string }>(sql`select encode(content,'base64') as data from media_files where name=${name}`);
    if (!file) return reply(409);
    const bytes = Buffer.from(file.data, "base64");
    if (hash !== digest(bytes)) return reply(409);
    let clean = verdict === "clean";
    if (clean) {
      try {
        await checkReadablePdf(bytes);
      } catch (e) {
        if (!(e instanceof Problem) || e.status !== 400) throw e;
        clean = false;
      }
    }
    const data = { ...item.d };
    delete data.pendingPdf;
    data.published = "";
    if (clean) data.pdf = name;
    else {
      data.rejectedPdf = "yes";
      await rows(sql`delete from media_files where name=${name}`);
    }
    await update(item, data);
    return reply(204);
  });
}
