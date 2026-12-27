import { documentFont, shape } from "./document-font";
import { PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import QRCode from "qrcode";
import { check, ist, origin } from "./core";
import { get, type Data } from "./db";
import { certificateLayout, certificateLayoutSchema } from "./certificate-layout";
import { loadPrivateMedia, store } from "./media";

export async function saveCertificateImage(file: File) {
  check(file.size <= 4000000, "Use a Canva PNG or JPG under 4 MB.", 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  let image: Buffer;
  try {
    const input = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning" });
    const meta = await input.metadata();
    if (!["png", "jpeg", "webp"].includes(meta.format || "") || (meta.pages || 1) !== 1)
      throw Error();
    image = await input.rotate().resize(2400, 1600, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).webp({ quality: 95 }).toBuffer();
    const { width, height } = await sharp(image).metadata();
    if (width < 800 || height < 500 || width / height < 1.2 || width / height > 2)
      throw Error();
  } catch {
    check(false, "Use a clear landscape Canva image (A4 or similar), at least 800 × 500 pixels.", 400);
  }
  return store(image!);
}

export function layoutFromFields(fields: Data) {
  const layout = certificateLayoutSchema.parse({
    ...Object.fromEntries(
      ["nameX", "nameY", "nameSize", "codeX", "codeY", "qrX", "qrY", "qrSize"].map(
        key => [key, fields[key]?.trim() ? Number(fields[key]) : NaN],
      ),
    ),
    ink: fields.ink,
  });
  // Keep the square QR inside even on a wide 2:1 certificate.
  check(layout.qrX >= layout.qrSize / 2 && layout.qrX <= 100 - layout.qrSize / 2
    && layout.qrY >= layout.qrSize && layout.qrY <= 100 - layout.qrSize,
    "Move the QR away from the edge or reduce its size.", 400);
  return JSON.stringify(layout);
}

export async function renderCertificate(d: Data, event: Data) {
  const doc = await PDFDocument.create();
  const url = origin() + "/verify/" + d.certificate;
  const source = event.certificateTemplate ? await loadPrivateMedia(event.certificateTemplate) : undefined;
  if (event.certificateTemplate && !source) throw Error("Certificate template missing");
  const bg = source ? await sharp(source).metadata() : undefined;
  const layers: {input:Buffer;left:number;top:number}[] = [];
  const width = 840, height = bg ? width * bg.height / bg.width : 594;
  const page = doc.addPage([width, height]);
  async function line(value: string, x: number, y: number, size: number, ink: string, max = 740) {
    // Rasterise the bundled outlines at double resolution before flattening the PDF.
    const px = Math.round(size * 2);
    const text = value.normalize().replace(/\p{Cc}/gu, " ").trim() || "—";
    const run = shape(text, documentFont(false), px, max * 2);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(run.width + px)}" height="${px * 2}">
      <g fill="${ink}" transform="translate(${px / 2} ${px * 1.2}) scale(${run.fit} 1)">${run.paths}</g>
    </svg>`;
    const bytes = await sharp(Buffer.from(svg)).trim({ threshold: 1 }).png().toBuffer();
    if (bg) {
      const scale = bg.width / width;
      const meta = await sharp(bytes).metadata();
      const w = Math.max(1,Math.round(Math.min(max, meta.width / 2) * scale));
      const h = Math.max(1,Math.round(w * meta.height / meta.width));
      layers.push({input: await sharp(bytes).resize(w,h).png().toBuffer(),
        left: Math.round(x * scale - w / 2), top: Math.round((height-y)*scale - h / 2)});
      return;
    }
    const img = await doc.embedPng(bytes);
    const w = Math.min(max, img.width / 2);
    const h = w * img.height / img.width;
    page.drawImage(img, { x: x - w / 2, y: y - h / 2, width: w, height: h });
  }
  const qrImage = (size:number) => QRCode.toBuffer(url, { errorCorrectionLevel: "M", width: size, margin: 4 });
  if (bg) {
    const l = certificateLayout(event.certificateLayout);

    const x = (p: number) => width * p / 100;
    const y = (p: number) => height * (100 - p) / 100;
    const max = (p: number) => 2 * Math.min(x(p), width - x(p)) - 12;
    const ink = l.ink === "dark" ? "#131313" : "#ffffff";
    await line(d.name, x(l.nameX), y(l.nameY), height * l.nameSize / 100, ink, max(l.nameX));
    await line("Certificate ID: " + d.certificate, x(l.codeX), y(l.codeY), 10, ink, max(l.codeX));
    const size = Math.round(bg.width * l.qrSize / 100);
    layers.push({ input: await qrImage(size), left: Math.round(bg.width*l.qrX/100-size/2),
      top: Math.round(bg.height*l.qrY/100-size/2) });
    // Flatten before embedding to avoid including the blank signed artwork as a separate PDF object.
    const combined = await sharp(source).composite(layers).jpeg({quality:96,chromaSubsampling:"4:4:4"}).toBuffer();
    page.drawImage(await doc.embedJpg(combined), {x:0,y:0,width,height});
  } else {
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.035, 0.04, 0.04) });
    page.drawRectangle({ x: 20, y: 20, width: 800, height: 554, borderWidth: 1, borderColor: rgb(1, 0.95, 0.26) });
    await line("E-CELL  /  KNIT SULTANPUR", 420, 526, 16, "#fff342");
    await line("Certificate of participation", 420, 454, 40, "#ffffff");
    await line("This certifies that", 420, 401, 16, "#ffffff");
    await line(d.name, 420, 337, 38, "#fff342");
    await line("attended " + d.title, 420, 277, 24, "#ffffff");
    await line("Check-in · " + ist(d.checked), 420, 235, 14, "#ffffff");
    page.drawImage(await doc.embedPng(await qrImage(360)), { x: 369, y: 95, width: 102, height: 102 });
    await line("Certificate ID: " + d.certificate, 420, 70, 12, "#ffffff");
    await line(url, 420, 47, 10, "#ffffff");
  }
  return Buffer.from(await doc.save());
}

// The outbox stores a reference, not a copy of a student's PDF or the signature image.
export async function issuedCertificate(key: string, code: string, address?: string) {
  const row = await get("attendance", key);
  if (row?.d.status !== "Attended" || !row.d.certificate || row.d.certificate !== code
    || (address && row.d.email !== address) || !row.parent) return;
  const event = await get("events", row.parent);
  if (event) return { row, event };
}
