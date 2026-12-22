import { afterEach, expect, it, vi } from "vitest";
import { config } from "../lib/security";

afterEach(() => { vi.unstubAllEnvs(); });

it("requires an explicit opt-in for open HTTPS sign-in", () => {
  vi.stubEnv("ORIGIN", "https://example.org");
  vi.stubEnv("ALLOWED_DOMAINS", " ");
  vi.stubEnv("ALLOW_OPEN_SIGNIN", "0");
  expect(config).toThrow(/ALLOWED_DOMAINS/);
  vi.stubEnv("ALLOW_OPEN_SIGNIN", "1");
  expect(config).not.toThrow();
});

it("rejects unprotected remote SMTP on HTTPS", () => {
  vi.stubEnv("ORIGIN", "https://example.org");
  vi.stubEnv("ALLOWED_DOMAINS", "knit.ac.in");
  vi.stubEnv("SMTP_PLAIN", "1");
  vi.stubEnv("SMTP_HOST", "smtp.example.org");
  expect(config).toThrow(/TLS/);
  vi.stubEnv("SMTP_PLAIN", "0");
  expect(config).not.toThrow();
});
