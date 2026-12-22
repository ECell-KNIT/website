import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { sendResend } from "../lib/resend";
import { sign } from "../lib/core";
import { POST } from "../app/api/outbox/route";
import { mailEnabled } from "../lib/provider";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("uses Resend over HTTPS without SMTP and keeps retries idempotent", async () => {
  vi.stubEnv("SMTP_HOST", "");
  vi.stubEnv("MAIL_PROVIDER", "resend");
  vi.stubEnv("RESEND_FROM", "E-Cell <sender@example.org>");
  vi.stubEnv("RESEND_API_KEY", "test-only");
  expect(mailEnabled()).toBe(true);
  const http = vi.fn(async (_url: string, _opts: RequestInit) => Response.json({ id: "example" }));
  vi.stubGlobal("fetch", http);
  const letter = {
    to: "user@example.org",
    subject: "Event",
    body: "Info",
    ticket: "fake",
    unsubscribe: "https://example.org/remove",
  };
  await sendResend(letter, "job1");
  await sendResend(letter, "job1");
  expect(http.mock.calls[0][0]).toBe("https://api.resend.com/emails");
  const opts = http.mock.calls[0][1];
  const body = JSON.parse(String(opts.body));
  expect(body.attachments[0].content).toMatch(/^iVBOR/);
  expect(body.headers["List-Unsubscribe"]).toBe("<https://example.org/remove>");
  expect(opts.headers).toEqual(http.mock.calls[1][1].headers);
  expect(new Headers(opts.headers).get("Idempotency-Key")).toBeTruthy();
  http.mockResolvedValueOnce(Response.json({ error: "private" }, { status: 429 }));
  await expect(sendResend(letter, "job1")).rejects.toThrow("Mail provider rejected delivery");
});
it("protects the function host and forwards a fresh form seed and CSP", () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("ORIGIN", "https://campus.example");
  vi.stubEnv("ALLOWED_DOMAINS", "knit.ac.in");
  const request = (host: string) =>
    new NextRequest("https://campus.example/signin", {
      headers: { host, "x-visitor": "untrusted", "x-vercel-forwarded-for": "192.0.2.10" },
    });
  expect(proxy(request("other.example")).status).toBe(403);
  const reply = proxy(request("campus.example"));
  expect(reply.headers.get("set-cookie")).toContain("HttpOnly");
  expect(reply.headers.get("x-middleware-request-cookie")).toMatch(/^seed=/);
  expect(reply.headers.get("x-middleware-request-x-visitor")).toBe(sign("ip:192.0.2.10"));
  expect(reply.headers.get("content-security-policy")).toContain("nonce-");
});
it("rejects missing and invalid scheduled mail credentials", async () => {
  vi.stubEnv("KNIT_FUNCTIONS", "1");
  vi.stubEnv("OUTBOX_SECRET", "a".repeat(48));
  const url = "https://campus.example/api/outbox";
  expect((await POST(new Request(url))).status).toBe(404);
  expect((await POST(new Request(url, { headers: { authorization: "Bearer wrong" } }))).status).toBe(
    404,
  );
});
