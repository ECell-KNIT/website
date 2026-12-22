import { createServer } from "node:net";
import { once } from "node:events";
import { PDFDocument } from "pdf-lib";
import { expect, test, vi, afterEach } from "vitest";
import { scanPdf, validatePdf } from "../lib/pdf-upload";

afterEach(() => {
  vi.unstubAllEnvs();
});
test.each([
  ["stream: OK\0", 200],
  ["stream: test FOUND\0", 400],
  ["stream: ERROR\0", 503],
  ["stream: OK", 503],
  ["", 503],
] as const)("scanner reply %s", async (reply, status) => {
  const bytes = Buffer.alloc(65537, 42);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(65536);
  const expected = Buffer.concat([
    Buffer.from("zINSTREAM\0"),
    size,
    bytes.subarray(0, 65536),
    Buffer.from([0, 0, 0, 1, 42, 0, 0, 0, 0]),
  ]);
  let received = Buffer.alloc(0);
  const server = createServer((socket) => {
    socket.on("data", (part) => {
      received = Buffer.concat([received, Buffer.from(part)]);
      if (received.length >= expected.length && reply) socket.end(reply);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    const result = scanPdf(bytes, "127.0.0.1", address.port, 1000);
    if (status === 200) await expect(result).resolves.toBeUndefined();
    else await expect(result).rejects.toMatchObject({ status });
    expect(received.equals(expected)).toBe(true);
  } finally {
    server.close();
  }
});
test("production requires a scanner and test mode validates PDF structure", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const file = new File([new Uint8Array(await doc.save())], "ok.pdf", { type: "application/pdf" });
  vi.stubEnv("CLAMAV_HOST", "");
  vi.stubEnv("NODE_ENV", "production");
  await expect(validatePdf(file)).rejects.toMatchObject({ status: 503 });
  vi.stubEnv("NODE_ENV", "test");
  expect((await validatePdf(file)).length).toBe(file.size);
  await expect(
    validatePdf(new File([file, "junk"], "bad.pdf", { type: file.type })),
  ).rejects.toMatchObject({ status: 400 });
});
