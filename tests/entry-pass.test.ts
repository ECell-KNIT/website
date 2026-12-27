import { randomUUID } from "node:crypto";
import jsQR from "jsqr";
import sharp from "sharp";
import { expect, it } from "vitest";
import { token } from "../lib/core";
import { mailAttachments } from "../lib/mail-attachments";

it("keeps the signed QR readable on a phone with wrapped event and attendee details", async () => {
  const ticket = randomUUID() + "." + token();
  const files = await mailAttachments({
    to: "test@example.org",
    subject: "Registration confirmed",
    body: "",
    ticket,
    pass: {
      title: "The Corporate Conspiracy <Final> & Entrepreneurship Challenge",
      starts: "2027-02-14T14:30",
      venue: "IISF Hall, Kamla Nehru Institute of Technology, Sultanpur",
      name: "Aarav Kumar Sharma Singh Choudhary",
      roll: "25201",
    },
  });
  expect(files?.[0].filename).toBe("ticket.png");
  const { data, info } = await sharp(files![0].content)
    .resize(320)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(info.height).toBeGreaterThan(info.width);
  expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(ticket);
});

it("renders distinct letter shapes instead of identical missing-font boxes", async () => {
  const { renderEntryPass } = await import("../lib/entry-pass");
  const proof = randomUUID() + "." + token();
  async function titlePixels(title: string) {
    const png = await renderEntryPass(proof, {
      title,
      starts: "2027-02-14T14:30",
      venue: "Hall",
      name: "Aarav",
      roll: "25201",
    });
    return sharp(png).extract({ left: 48, top: 180, width: 600, height: 100 }).raw().toBuffer();
  }
  expect((await titlePixels("MMMM")).equals(await titlePixels("IIII"))).toBe(false);
});
