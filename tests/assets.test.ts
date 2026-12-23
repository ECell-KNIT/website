import sharp from "sharp";
import { stat } from "node:fs/promises";
import { expect, it } from "vitest";

it("serves a WebP logo and a compact 1200 × 630 JPEG share image", async () => {
  expect(await sharp("public/knit.webp").metadata()).toMatchObject({
    format: "webp",
    width: 256,
    height: 256,
  });
  expect((await stat("public/knit.webp")).size).toBeLessThan(16 * 1024);
  const banner = "public/og-banner.jpg";
  expect(await sharp(banner).metadata()).toMatchObject({
    format: "jpeg",
    width: 1200,
    height: 630,
  });
  expect((await stat(banner)).size).toBeLessThan(200 * 1024);
});
