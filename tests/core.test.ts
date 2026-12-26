import { retryLink, takeDraft } from "../lib/retry";
import { describe, it, expect, vi } from "vitest";
import {
  base32,
  plain,
  totp,
  verifyOtp,
  formToken,
  checkForm,
  digest,
  local,
  ist,
  open,
  seal,
  token,
} from "../lib/core";
import { policies, address, cookie } from "../lib/security";
import { validate, state, repeat, version } from "../lib/catalog";
import { csvCell, csv } from "../lib/manage";
import { markdown } from "../lib/extensions";
import type { Data, Item } from "../lib/db";
const item = (kind: string, d: Data) => ({ id: "demo", kind, d, created: new Date(0) }) as Item;
describe("security", () => {
  it("checks RFC 6238 SHA-1 vector, six digits and monotonic counter", () => {
    const b = Buffer.from("12345678901234567890");
    expect(base32(b)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(totp(b, 1)).toBe("287082");
    expect(verifyOtp(b, "287082", -1, 59000)).toBe(1);
    expect(verifyOtp(b, "287082", 1, 59000)).toBeUndefined();
  });
  it("uses a salted password hash", async () => {
    const a = await digest("long passphrase with spaces");
    expect(await digest("long passphrase with spaces", a.split(".")[0])).toBe(a);
    expect(await digest("long passphrase with spaces")).not.toBe(a);
  });
  it("protects tokens against substitution, expiry and tampering", () => {
    const s = token(),
      c = formToken(s, "apply");
    checkForm(s, "apply", c);
    for (const fn of [
      () => checkForm(token(), "apply", c),
      () => checkForm(s, "idea", c),
      () => checkForm(s, "apply", formToken(s, "apply", 0)),
      () => open("abc"),
    ])
      expect(fn).toThrow();
    expect(open(seal("secret"))).toBe("secret");
  });
  it("trusts only configured proxy and emits redacted diagnostic", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const h = { "x-real-ip": "192.0.2.1" };
    expect(address(h, "local", false)).toBe("local");
    expect(address(h, "local", false)).toBe("local");
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().join("")).not.toContain(h["x-real-ip"]);
    log.mockRestore();
    expect(address(h, "local", true)).toBe(h["x-real-ip"]);
  });
  it("sets host-only HSTS, limited camera and secure browser cookies", () => {
    const p = policies("/", true);
    expect(p["Strict-Transport-Security"]).toBe("max-age=31536000");
    expect(p["Permissions-Policy"]).toContain("camera=()");
    expect(policies("/admin/attendance/scan", true)["Permissions-Policy"]).toContain("camera=(self)");
    for (const s of [
      "default-src 'self'",
      "form-action 'self'",
      "base-uri 'none'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "img-src 'self' data:",
      "'nonce-",
    ])
      expect(p["Content-Security-Policy"]).toContain(s);
    vi.stubEnv("ORIGIN", "https://knit.example");
    expect(cookie("sid")).toContain("HttpOnly; SameSite=Lax; Secure");
    expect(cookie("sid")).not.toContain("Max-Age");
    vi.unstubAllEnvs();
  });
  it.each(["=SUM(A1)", " +33", "  -47", "\tHello", "\rHello", "\nHello", "  @test"])(
    "escapes CSV %j",
    (s) => expect(csvCell(s)).toBe("\"'" + s + '"'),
  );
  it("includes historical question headers and dates", async () => {
    const res = csv([
      item("applications", { answers: '{"=test":"word"}' }),
      item("applications", { answers: '{"old":"=yes"}' }),
    ]);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.text();
    for (const s of ["'=", "old", "IST"]) expect(body).toContain(s);
  });
  it("blocks raw markup, remote images and script URLs", () => {
    const html = markdown(
      "<script>alert(1)</script> [run](javascript:alert(1)) ![track](https://example.org/x)",
    );
    expect(html).not.toMatch(/<script|<img|href="javascript:/);
  });
});
describe("validation", () => {
  const f = { name: "Name", post: "Professor", graduation: "2025", group: "Professor in charge" };
  it("rejects invalid alumni and clears unrelated data", () => {
    expect(validate("people", f, [])).not.toHaveProperty("graduation");
    expect(() =>
      validate("people", { ...f, group: "Alumni", company: "Role", graduation: "" }, []),
    ).toThrow();
    expect(
      validate("people", { ...f, group: "Team", branch: "CSE", year: "2" }, ["CSE"]),
    ).not.toHaveProperty("graduation");
    expect(() =>
      validate("people", { ...f, group: "Team", branch: "Unknown", year: "5" }, ["CSE"]),
    ).toThrow();
  });
  it("enforces half-open time windows and IST date boundaries", () => {
    const d = { state: "Active", starts: "2026-01-01T00:00", ends: "2026-01-01T00:01" };
    expect(state(item("rounds", d), d.starts)).toBe("Open");
    expect(state(item("rounds", d), d.ends)).toBe("Closed");
    expect(state(item("announcements", { ...d, state: "Live" }), d.ends)).toBe("Expired");
    expect(local(new Date("2025-12-31T18:30Z"))).toBe(d.starts);
    expect(ist(d.starts)).toContain("IST");
  });
  it("normalises roles, enforces duplicates and detects schema changes", () => {
    const form = new FormData();
    form.append("roleName", " Design ");
    const r = repeat(form);
    expect(r.roles).toBe('["Design"]');
    form.append("roleName", "design");
    expect(() => repeat(form)).toThrow();
    expect(version(item("rounds", r))).not.toBe(version(item("rounds", { ...r, roles: "[]" })));
  });
  it("keeps one registration mode and safe links", () => {
    const e = {
      title: "Talk",
      slug: "talk",
      description: "Description",
      venue: "Hall",
      starts: "2026-01-01T12:00",
      ends: "2026-01-01T14:00",
      mode: "Internal",
      capacity: "12",
      link: "https://example.org",
    };
    expect(validate("events", e, [])).not.toHaveProperty("link");
    const talk = { ...e, etalk: "yes", published: "yes", speaker: "Guest" };
    expect(() => validate("events", { ...talk, speaker: "" }, [])).toThrow();
    expect(() => validate("events", { ...talk, recording: "https://example.org" }, [])).toThrow();
    expect(validate("events", { ...talk, recording: "https://youtu.be/example1234" }, []).recording)
      .toBe("https://www.youtube.com/watch?v=example1234");
    expect(() => validate("events", { ...e, registerUntil: e.ends }, [])).toThrow();
    expect(validate("events", { ...e, registerUntil: e.starts }, []).registerUntil).toBe(e.starts);
    expect(() => validate("events", { ...e, mode: "External", link: "javascript:bad" }, [])).toThrow();
    expect(() => validate("events", { ...e, ends: e.starts }, [])).toThrow();
  });
});
it("restricts Continue links to local form paths", async () => {
  for (const path of [
    "//external.test",
    "/\\external.test",
    "/%2fexternal.test",
    "https://external.test",
    "/a/..//external.test",
    "/\texternal.test",
  ])
    expect(await plain(400, "Invalid", path).text()).toContain('href="/">Continue');
});
it("binds one-use retries to the path, seed and session and excludes secrets", () => {
  const form = new FormData();
  for (const name of ["email", "code", "otp", "password", "loginCode", "_csrf", "secret", "token"])
    form.set(name, "value");
  const link = retryLink("/signin/code", "browser", "sid", "redeem", form);
  const nonce = link.split("retry=")[1];
  expect(takeDraft("other", "sid", "/signin/code", nonce)).toBeUndefined();
  expect(takeDraft("browser", "sid", "/ideas", nonce)).toBeUndefined();
  expect(takeDraft("browser", "other", "/signin/code", nonce)).toBeUndefined();
  const read = () => takeDraft("browser", "sid", "/signin/code", nonce);
  expect(read()?.fields.toString()).toBe("email=value");
  expect(read()).toBeUndefined();
});
it("every editor and student record kind has a strict storage schema", async () => {
  const { schemas, validateRecord } = await import("../lib/schema");
  const { catalog } = await import("../lib/catalog");
  for (const kind of [
    ...Object.keys(catalog),
    "attendance",
    "profiles",
    "connections",
    "blocks",
    "gallery",
  ]) {
    expect(Object.hasOwn(schemas, kind)).toBe(true);
    expect(() => validateRecord(kind, { unexpected: 42 })).toThrow(/Invalid/);
  }
  for (const answers of ["bad json", "[]", '{"question":42}'])
    expect(() =>
      validateRecord("applications", {
        name: "Name",
        email: "n@example.org",
        roll: "25204",
        branch: "CSE",
        year: "2",
        title: "Round",
        role: "Tech",
        status: "New",
        answers,
      }),
    ).toThrow(/answers/);
});
it("keeps the QR asset compact, licensed and documented for the supported Node release", async () => {
  const { stat, readFile } = await import("node:fs/promises");
  expect((await stat("public/qr.js")).size).toBeLessThan(150000);
  expect(await readFile("public/jsqr-license.txt", "utf8")).toContain("Apache License");
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  expect(pkg.engines.node).toBe(">=24.7");
  const guide = await readFile("README.md", "utf8");
  for (const [, file] of guide.matchAll(/\]\((docs\/[\w.-]+\.md)(?:#[^)]+)?\)/g))
    expect((await stat(file)).isFile()).toBe(true);
});
