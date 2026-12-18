import { z } from "zod";
import {
  argon2,
  createHmac,
  randomBytes,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function check(value: unknown, message = "Access denied", status = 403): asserts value {
  if (!value) throw new Problem(message, status);
}
export const id = z.uuid();
export const text = (max = 180, min = 1) => z.string().trim().min(min).max(max);
export const email = z.email().max(254).toLowerCase();
export const token = () => randomBytes(32).toString("base64url");
export const origin = () => new URL(z.url().parse(process.env.ORIGIN)).origin;
export function sign(data: string) {
  return createHmac("sha256", z.string().min(40).parse(process.env.SECRET_KEY))
    .update(data)
    .digest("base64url");
}
export function same(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const key = () => Buffer.from(sign("encryption-v1"), "base64url");
export function seal(s: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(), iv);
  return Buffer.concat([iv, c.update(s), c.final(), c.getAuthTag()]).toString("base64url");
}
export function open(s: string) {
  const buf = Buffer.from(s, "base64url"),
    c = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
  c.setAuthTag(buf.subarray(-16));
  return Buffer.concat([c.update(buf.subarray(12, -16)), c.final()]).toString();
}
export async function digest(password: string, salt = randomBytes(16).toString("hex")) {
  const hash = await new Promise<Buffer>((resolve, reject) =>
    argon2(
      "argon2id",
      {
        message: password,
        nonce: Buffer.from(salt, "hex"),
        parallelism: 1,
        tagLength: 32,
        memory: 65536,
        passes: 3,
      },
      (err, result) => (err ? reject(err) : resolve(result)),
    ),
  );
  return salt + "." + hash.toString("hex");
}
export function base32(b: Buffer) {
  const bits = [...b].map((x) => x.toString(2).padStart(8, "0")).join("");
  return bits
    .match(/.{1,5}/g)!
    .map((s) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[parseInt(s.padEnd(5, "0"), 2)])
    .join("");
}
export function totp(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(counter).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}
export function verifyOtp(secret: Buffer, code: string, last: number, now = Date.now()) {
  const step = Math.floor(now / 30000);
  return [step, step - 1, step + 1].find((n) => n > last && same(totp(secret, n), code));
}
export function local(t: Date | number = Date.now()) {
  return new Date(+t + 19800000).toISOString().slice(0, 16);
}
export const moment = (value: string) => new Date(value + ":00+05:30");
export function ist(
  v: Date | string,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
) {
  return (
    (typeof v === "string" ? moment(v) : v).toLocaleString("en-IN", {
      ...options,
      timeZone: "Asia/Kolkata",
    }) + " IST"
  );
}
export const datetime = z.iso.datetime({ local: true, precision: -1 }).refine((x) => x.length === 16);
export const limit = (key: string, n: number) =>
  z.coerce
    .number()
    .int()
    .positive()
    .max(1000000)
    .parse(process.env[key] || n);
export const siteSections: Record<string, string> = {
  homepage: "Home page",
  contact: "Contact and social links",
  academic: "Branches",
  privacy: "Privacy notice",
  impact: "Impact totals",
};
export const sections: Record<string, string> = {
  analytics: "Analytics",
  people: "People",
  students: "Students",
  events: "Events",
  attendance: "Attendance",
  rounds: "Recruitment",
  applications: "Applications",
  ideas: "Idea Notebook",
  announcements: "Announcements",
  faqs: "FAQs",
  pitches: "Startup submissions",
  startups: "Startups",
  mentors: "Mentors and speakers",
  requests: "Session requests",
  categories: "Resource categories",
  resources: "Resources",
  posts: "Founder stories",
  sponsors: "Sponsors and partners",
  reports: "Reports",
  jobs: "Delivery history",
  ...siteSections,
};
export const privileges = ["view", "create", "edit", "delete", "export"];
export const roles: Record<string, Record<string, string[]>> = {
  director: { "*": privileges },
  reviewer: Object.fromEntries(
    ["pitches", "applications", "ideas", "requests", "reports"].map((k) => [k, ["view", "edit"]]),
  ),
  editor: Object.fromEntries(
    [
      "people",
      "events",
      "announcements",
      "faqs",
      "startups",
      "categories",
      "resources",
      "posts",
      "sponsors",
      "mentors",
    ].map((k) => [k, ["view", "create", "edit", "delete"]]),
  ),
  gate: { attendance: ["view", "edit"] },
};
export const formToken = (seed: string, op: string, now = Date.now()) => {
  const body = now + "." + token();
  return body + "." + sign(JSON.stringify([seed, op, body]));
};
export function checkForm(seed: string, op: string, value: string) {
  const [time, rand, signature, ...extra] = value.split(".");
  check(
    seed.length >= 32 &&
      !extra.length &&
      Number(time) > Date.now() - 14400000 &&
      same(signature || "", sign(JSON.stringify([seed, op, time + "." + rand]))),
    "Reload the form and try again.",
  );
}
export const message = (code: number) =>
  ({
    403: "Access denied",
    404: "Page not found",
    429: "Too many attempts. Please try again later.",
    500: "Something went wrong. Please try again later.",
  })[code] || "Please check this submission.";
export function localPath(value: string) {
  return /^\/(?:[\w-]+(?:\/[\w-]+)*)?(?:\?[a-zA-Z0-9_=+&%.*~-]*)?$/.test(value) ? value : "/";
}
export function plain(status: number, body = message(status), back = "/") {
  const escapeHTML = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  return new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta charset="utf-8"><title>E-Cell KNIT</title><link rel="stylesheet" href="/site.css"><main class="wrap inner"><div class="label">E-Cell KNIT</div><h2 role="alert" aria-live="assertive">' +
      escapeHTML(body) +
      '</h2><a class="btn" href="' +
      escapeHTML(localPath(back)) +
      '">Continue</a></main></html>',
    {
      status,
      headers: {
        "Content-Type": "text/html;charset=utf-8",
        "Cache-Control": "private, no-store",
        ...(status === 429 ? { "Retry-After": "600" } : {}),
      },
    },
  );
}
