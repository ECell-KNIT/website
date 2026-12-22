import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { pdf, root } from "../lib/media";

async function run() {
  const mode = process.argv[2];
  assert(mode === "online" || mode === "offline");
  assert.equal(process.env.CLAMAV_HOST, "127.0.0.1");
  const dir = await mkdtemp(join(tmpdir(), "knit-pdf-"));
  process.env.DATA_DIR = dir;
  try {
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = Buffer.from(await doc.save());
    const file = new File([bytes], "preview.pdf", { type: "application/pdf" });
    if (mode === "online") {
      const name = await pdf(file);
      assert.deepEqual(await readFile(join(root(), name)), bytes);
    } else {
      await assert.rejects(pdf(file), { status: 503 });
      assert.deepEqual(await readdir(dir), []);
    }
    console.log("PASS PDF storage", mode);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
