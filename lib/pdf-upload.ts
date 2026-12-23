import { createConnection } from "node:net";
import { PDFDocument } from "pdf-lib";
import { check, Problem } from "./core";

const unavailable = () => new Problem("PDF scanning unavailable. Please retry later.", 503);

export function scanPdf(bytes: Buffer, host: string, port = 3310, timeout = 15000) {
  return new Promise<void>((resolve, reject) => {
    const socket = createConnection({ host, port });
    const timer = setTimeout(() => finish(unavailable()), timeout);
    function finish(error?: Problem) {
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve();
    }
    let reply = "";
    socket.once("error", () => finish(unavailable()));
    socket.once("close", () => finish(unavailable()));
    socket.once("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < bytes.length; i += 65536) {
        const part = bytes.subarray(i, i + 65536);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(part.length);
        socket.write(size);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.on("data", (chunk) => {
      reply += chunk.toString("utf8");
      if (reply.length > 4096) return finish(unavailable());
      if (!reply.includes("\0")) return;
      if (reply === "stream: OK\0") return finish();
      if (/^stream: [^\0]+ FOUND\0$/.test(reply))
        return finish(new Problem("PDF rejected by malware scanner.", 400));
      finish(unavailable());
    });
  });
}

export async function pdfEnvelope(f: File) {
  check(f.size <= 5242880 && f.type === "application/pdf", "Use a PDF up to 5 MB.", 400);
  const b = Buffer.from(await f.arrayBuffer());
  check(
    b.subarray(0, 5).toString() === "%PDF-" && /%%EOF\s*$/.test(b.subarray(-1024).toString("latin1")),
    "Use a PDF up to 5 MB.",
    400,
  );
  return b;
}

export async function validatePdf(f: File) {
  const b = await pdfEnvelope(f);
  const host = process.env.CLAMAV_HOST?.trim();
  if (host) await scanPdf(b, host);
  else if (process.env.NODE_ENV !== "test" && process.env.NODE_ENV !== "development")
    throw unavailable();
  await checkReadablePdf(b);
  return b;
}

export async function checkReadablePdf(b: Buffer) {
  try {
    const doc = await PDFDocument.load(b, { throwOnInvalidObject: true });
    if (!doc.getPageCount()) throw Error();
  } catch {
    throw new Problem("Use an unencrypted, readable PDF.", 400);
  }
}
