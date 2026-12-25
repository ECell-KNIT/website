import { mailEnabled, resendEnabled } from "./provider";
import { logFailure } from "./log";
import { rollPattern, sessionMonth, parseRoll } from "./identity";
import { isIP } from "node:net";
import { randomBytes } from "node:crypto";
import { origin, check, token, sign } from "./core";
import type { IncomingHttpHeaders } from "node:http";
let warned = false;
export function address(
  headers: IncomingHttpHeaders,
  ip: string,
  trust = process.env.TRUST_PROXY === "1",
) {
  const real = headers["x-real-ip"];
  if (!trust && !warned && (real || headers["x-forwarded-for"] || headers["x-forwarded-proto"])) {
    logFailure("unexpected_forwarding");
    warned = true;
  }
  return trust && typeof real === "string" && isIP(real) ? real : ip;
}
export function config() {
  check(["smtp", "resend"].includes(process.env.MAIL_PROVIDER || "smtp"), "Invalid mail provider");
  if (resendEnabled()) check(mailEnabled(), "Missing Resend settings");
  const u = new URL(origin());
  check(
    process.env.DATABASE_URL &&
      process.env.ORIGIN === u.origin &&
      (u.protocol === "https:" ||
        (process.env.LOCAL_HTTP === "1" &&
          u.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))),
    "Check DATABASE_URL and ORIGIN",
  );
  if (u.protocol === "https:") {
    check(
      (process.env.ALLOWED_DOMAINS ?? "knit.ac.in").trim() || process.env.ALLOW_OPEN_SIGNIN === "1",
      "Set ALLOWED_DOMAINS or explicitly opt into public sign-in.",
    );
    check(
      process.env.SMTP_PLAIN !== "1" ||
        ["localhost", "127.0.0.1", "::1"].includes(process.env.SMTP_HOST ?? ""),
      "Use TLS for remote SMTP.",
    );
  }
  sign("startup");
  sessionMonth();
  const example = process.env.ROLL_EXAMPLE || "25204";
  check(
    rollPattern().test(example) && parseRoll(example),
    "ROLL_EXAMPLE must match ROLL_NUMBER_PATTERN",
  );
}
export function policies(path: string, https: boolean, nonce = randomBytes(18).toString("base64")) {
  return {
    "Content-Security-Policy": `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin",
    "Permissions-Policy": `camera=${path === "/admin/attendance/scan" ? "(self)" : "()"}, microphone=(), geolocation=(), payment=(), usb=()`,
    "Cross-Origin-Opener-Policy": "same-origin",
    ...(https ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
  };
}
export const cookie = (name: string, value = token(), maxAge?: number) =>
  name +
  "=" +
  value +
  "; Path=/; HttpOnly; SameSite=Lax" +
  (origin().startsWith("https:") ? "; Secure" : "") +
  (!value ? "; Max-Age=0" : maxAge === undefined ? "" : "; Max-Age=" + maxAge);
