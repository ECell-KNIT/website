import { randomUUID } from "node:crypto";
import { mkdir, readFile, lstat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { type Data, type Item, sql, one } from "./db";
import { check, local, plain } from "./core";
import { can, who } from "./auth";
import { visible } from "./catalog";
export const root = () => resolve(process.env.DATA_DIR || "./private", "images");
export const filename = /^[a-f0-9]{32}\.(webp|pdf)$/;
export async function store(bytes: Buffer, ext = "webp") {
  await mkdir(root(), { recursive: true, mode: 0o700 });
  const name = randomUUID().replaceAll("-", "") + "." + ext;
  await writeFile(join(root(), name), bytes, { flag: "wx", mode: 0o600 });
  return name;
}
export function file(form: FormData, k: string) {
  const f = form.get(k);
  if (!(f instanceof File) || !f.size) return;
  check(f.size <= 5 * 1024 ** 2, "Maximum file size is 5 MB.", 400);
  return f;
}
export async function photo(bytes: Buffer, square = false) {
  check(bytes.length <= 5242880, "Maximum file size is 5 MB.", 400);
  try {
    const input = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning" });
    const meta = await input.metadata();
    if (
      !["jpeg", "png", "webp"].includes(meta.format) ||
      (meta.pages || 1) > 1 ||
      meta.width * meta.height > 16000000
    )
      throw Error();
    const full = await input
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 87 })
      .toBuffer();
    const thumb = await sharp(full)
      .resize(
        square ? { width: 480, height: 480, fit: "cover" } : { width: 800, withoutEnlargement: true },
      )
      .webp({ quality: 82 })
      .toBuffer();
    return { photo: await store(full), thumb: await store(thumb) };
  } catch {
    check(false, "Use a readable JPEG, PNG or WebP up to 16 megapixels.", 400);
  }
}
export async function pdf(f: File) {
  const b = Buffer.from(await f.arrayBuffer());
  check(
    f.size <= 5242880 &&
      f.type === "application/pdf" &&
      b.subarray(0, 5).toString() === "%PDF-" &&
      b.subarray(-1024).includes("%%EOF"),
    "Use a PDF up to 5 MB.",
    400,
  );
  try {
    const doc = await PDFDocument.load(b, { throwOnInvalidObject: true });
    if (!doc.getPageCount()) throw Error();
  } catch {
    check(false, "Use an unencrypted, readable PDF.", 400);
  }
  return store(b, "pdf");
}
export async function serve(req: Request, name: string, sid: string) {
  if (!filename.test(name)) return plain(404);
  const i = await one<Item & { parentdata: Data }>(
    sql`select r.*,p.d parentdata from records r left join records p on p.id=r.parent where r.d @> ${JSON.stringify({ photo: name })}::jsonb or r.d @> ${JSON.stringify({ thumb: name })}::jsonb or r.d @> ${JSON.stringify({ pdf: name })}::jsonb limit 1`,
  );
  if (!i) return plain(404);
  const pub =
    visible(i) &&
    (i.kind !== "gallery" || (i.parentdata?.published === "yes" && i.parentdata.ends <= local())) &&
    (i.kind !== "resources" || i.parentdata?.published === "yes");
  if (!pub && !can((await who(sid)).admin, i.kind === "gallery" ? "events" : i.kind)) return plain(404);
  const path = join(root(), name),
    info = await lstat(path).catch(() => null);
  if (!info?.isFile()) return plain(404);
  const doc = name.endsWith(".pdf"),
    etag = '"' + name + '"';
  const headers = {
    ETag: etag,
    "Last-Modified": info.mtime.toUTCString(),
    "Cache-Control": pub && !doc ? "public, max-age=300" : "private, no-store",
    "Content-Type": doc ? "application/pdf" : "image/webp",
    ...(doc ? { "Content-Disposition": "attachment; filename=resource.pdf" } : {}),
  };
  const match = req.headers.get("if-none-match");
  if (
    pub &&
    !doc &&
    (match
      ? match.split(",").some((x) => [etag, "*"].includes(x.trim().replace(/^W\//, "")))
      : Date.parse(req.headers.get("if-modified-since") || "") >= Math.floor(info.mtimeMs / 1000) * 1000)
  )
    return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(await readFile(path)), { headers });
}
