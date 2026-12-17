import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 8000 },
  use: {
    baseURL: process.env.ORIGIN,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    reducedMotion: "reduce",
    viewport: { width: 360, height: 780 },
  },
});
