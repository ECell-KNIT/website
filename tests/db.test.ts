import { execFile, spawnSync } from "node:child_process";
import { beforeAll, beforeEach, afterAll, expect, it, vi } from "vitest";
import { mkdtemp, rm, readFile, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import sharp from "sharp";
import {
  add,
  update,
  get,
  list,
  rows,
  one,
  sql,
  atomic,
  pool,
  migrate,
  type Student,
  type Admin,
} from "../lib/db";
import { token, digest, local, open, totp, sign, seal } from "../lib/core";
import { attempt, can, enroll, login, session, who } from "../lib/auth";
import { work } from "../lib/delivery";
import { mail, type Letter } from "../lib/mail";
import { apply, submitIdea } from "../lib/submission";
import { manage, ticket } from "../lib/manage";
import { cancel, register, community, connections, newsletter, studentAction } from "../lib/student";
import { cleanup, purge, demo } from "../lib/maintenance";
import { root, serve, photo, pdf } from "../lib/media";
import { backup, restore } from "../lib/backup";
import { version, overlap, validate } from "../lib/catalog";
import { PDFDocument } from "pdf-lib";
let dir: string;
const ago = () => local(Date.now() - 3600000),
  later = () => local(Date.now() + 3600000);
const secret = randomBytes(20),
  password = token(),
  hash = await digest(password);
const admin = async () =>
  (await one<Admin>(
    sql`insert into admins(username,password,role,device) values('owner',${hash},'director',${seal(secret.toString("hex"))}) returning *`,
  ))!;
const student = async (n: number) =>
  (await one<Student>(
    sql`insert into students(email,name,roll,branch,year) values(${n + "@example.org"},'Test',${"ROLL" + n},'CSE',2) returning *`,
  ))!;
const event = () =>
  add("events", {
    title: "Test",
    slug: randomUUID(),
    venue: "Hall",
    description: "Talk",
    starts: local(Date.now() + 1800000),
    ends: later(),
    mode: "Internal",
    capacity: "1",
    published: "yes",
  });
const round = () =>
  add("rounds", {
    title: "Test",
    notice: "Recruitment",
    state: "Active",
    starts: ago(),
    ends: later(),
    roles: '["Events"]',
    questions: '[{"prompt":"Why","choices":[],"max":10,"type":"Long text","required":true}]',
  });
const sid = (cookie: string) => cookie.split(";")[0].slice(4);
beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
    throw Error("Requires disposable _test database");
  dir = await mkdtemp(join(tmpdir(), "knit-test-"));
  process.env.DATA_DIR = join(dir, "private");
  process.env.BACKUP_KEY_FILE = join(dir, "backup.key");
  await writeFile(process.env.BACKUP_KEY_FILE, randomBytes(32), {
    flag: "wx",
    mode: 0o600,
  });
  process.env.SMTP_HOST = "example.invalid";
  await migrate();
});
beforeEach(async () => {
  await pool.query(
    "truncate records,students,admins,jobs,buckets,receipts,challenges,subscribers,media_files restart identity cascade",
  );
});
afterAll(async () => {
  await pool.end();
  if (dir) await rm(dir, { force: true, recursive: true });
});
it("holds fixed limits under concurrency without raw keys", async () => {
  const results = await Promise.all(Array.from({ length: 35 }, () => attempt("192.0.2.1", 30)));
  expect(results.filter(Boolean)).toHaveLength(30);
  expect(JSON.stringify(await rows(sql`select * from buckets`))).not.toContain("192.0.2.1");
  await rows(sql`update buckets set expires=now()`);
  expect(await attempt("192.0.2.1", 30)).toBe(true);
});
it("rotates pending, consumes OTP, rejects replay and expires sessions", async () => {
  await admin();
  const start = async () =>
    sid((await atomic(() => login("password", { username: "owner", password }, {}, "", "net"))).cookie!);
  const code = totp(secret, Math.floor(Date.now() / 30000));
  const old = await start(),
    pending = await who(old);
  expect(pending.admin).toBeUndefined();
  expect(pending.pending).toBeDefined();
  const done = await atomic(() => login("otp", { code }, pending, old, "net"));
  const fresh = sid(done.cookie!);
  expect(await who(old)).toEqual({});
  expect((await who(fresh)).admin).toBeDefined();
  const next = await start();
  expect((await login("otp", { code }, await who(next), next, "net")).error).toBe(403);
  await rows(sql`update sessions set expires=now()`);
  expect(await who(next)).toEqual({});
  expect(await who(fresh)).toEqual({});
});
it("allows only a password-authenticated configured admin to use a single-use email OTP", async () => {
  const a = await admin();
  const act = (action: string, fields: Record<string, string>, value = "", ip = "net") =>
    atomic(async () => login(action, fields, await who(value, true), value, ip));
  const start = async () => sid((await act("password", { username: "owner", password })).cookie!);
  const first = await start();
  expect((await act("admin_email_send", {}, first)).error).toBe(403);
  expect((await act("admin_email_send", {})).error).toBe(403);
  await rows(sql`update admins set email_otp='admin@example.org' where id=${a.id}`);
  expect((await act("admin_email_send", { email: "attacker@example.org" }, first)).to).toBe(
    "/admin/verify/email?sent=1",
  );
  expect((await act("admin_email_send", {}, first)).error).toBe(429);
  expect(await rows(sql`select * from jobs`)).toHaveLength(1);
  let letter: Letter | undefined;
  expect(
    await work(async (message) => {
      letter = message;
    }),
  ).toBe(true);
  expect(letter?.to).toBe("admin@example.org");
  const code = letter!.body.match(/code is (\d{6})/)![1];
  const saved = await one<{ token: string; email: string; expires: Date }>(
    sql`select * from challenges`,
  );
  expect(saved?.token).not.toBe(code);
  expect(saved?.email).toMatch(/^admin-email:/);
  expect(Number(saved?.expires) - Date.now()).toBeLessThanOrEqual(300000);
  const second = await start();
  expect((await act("admin_email_verify", { code }, second, "other")).error).toBe(403);
  expect((await who(second)).admin).toBeUndefined();
  expect(
    (await act("admin_email_verify", { code: code === "000000" ? "111111" : "000000" }, first)).error,
  ).toBe(403);
  const done = await act("admin_email_verify", { code }, first);
  expect((await who(sid(done.cookie!))).admin?.id).toBe(a.id);
  expect(await who(first)).toEqual({});
  expect((await act("admin_email_verify", { code }, first)).error).toBe(403);
  expect(await rows(sql`select * from challenges`)).toHaveLength(0);
});

it("skips expired or revoked admin email jobs and retains authenticator login", async () => {
  const a = await admin();
  await rows(sql`update admins set email_otp='admin@example.org' where id=${a.id}`);
  const act = (action: string, fields: Record<string, string>, value = "") =>
    atomic(async () => login(action, fields, await who(value, true), value, "net"));
  const value = sid((await act("password", { username: "owner", password })).cookie!);
  await act("admin_email_send", {}, value);
  const payload = (await one<{ payload: string }>(sql`select payload from jobs`))!.payload;
  const code = (JSON.parse(open(payload)) as Letter).body.match(/code is (\d{6})/)![1];
  await rows(sql`update challenges set expires=now()-interval '1 second'`);
  const send = vi.fn(async (_message: Letter) => {});
  await work(send);
  expect(send).not.toHaveBeenCalled();
  expect((await one<{ state: string }>(sql`select state from jobs`))?.state).toBe("Skipped");
  expect((await act("admin_email_verify", { code }, value)).error).toBe(403);
  await rows(sql`update buckets set expires=now()-interval '1 second'`);
  await act("admin_email_send", {}, value);
  const payload2 = (await one<{ payload: string }>(
    sql`select payload from jobs order by id desc limit 1`,
  ))!.payload;
  const code2 = (JSON.parse(open(payload2)) as Letter).body.match(/code is (\d{6})/)![1];
  await rows(sql`update admins set email_otp=null where id=${a.id}`);
  await work(send);
  expect(send).not.toHaveBeenCalled();
  expect((await act("admin_email_verify", { code: code2 }, value)).error).toBe(403);
  const done = await act("otp", { code: totp(secret, Math.floor(Date.now() / 30000)) }, value);
  expect((await who(sid(done.cookie!))).admin?.id).toBe(a.id);
});

it("shares the account-wide second-factor budget and bounds OTP send attempts", async () => {
  const a = await admin();
  await rows(sql`update admins set email_otp='admin@example.org' where id=${a.id}`);
  const act = (action: string, fields: Record<string, string>, value = "", ip = "net") =>
    atomic(async () => login(action, fields, await who(value, true), value, ip));
  const value = sid((await act("password", { username: "owner", password })).cookie!);
  for (let n = 0; n < 4; n++) {
    const result = await act("admin_email_send", {}, value, "net" + n);
    expect(n < 3 ? result.to : result.error).toBe(n < 3 ? "/admin/verify/email?sent=1" : 429);
    await rows(
      sql`update buckets set expires=now()-interval '1 second' where key=${sign("admin-email-cooldown:" + a.id)}`,
    );
  }
  expect(await rows(sql`select * from jobs`)).toHaveLength(3);
  expect(await rows(sql`select * from challenges`)).toHaveLength(1);
  for (let n = 0; n < 8; n++) {
    expect((await act("admin_email_verify", { code: "not-a-code" }, value, "ip" + n)).error).toBe(403);
  }
  expect(
    (await act("otp", { code: totp(secret, Math.floor(Date.now() / 30000)) }, value, "fresh-ip")).error,
  ).toBe(429);
});
it("locks username and IP after five failures for 15 minutes", async () => {
  await admin();
  for (let n = 1; n <= 5; n++)
    expect(
      (
        await atomic(() =>
          login("password", { username: "owner", password: "incorrect" }, {}, "", "net"),
        )
      ).error,
    ).toBe(n === 5 ? 429 : 403);
  expect((await login("password", { username: "owner", password }, {}, "", "net")).error).toBe(429);
  expect(
    (await login("password", { username: "owner", password }, {}, "", "other")).cookie,
  ).toBeDefined();
  expect(await one(sql`select key from buckets where expires>now()+interval '14 minutes'`)).toBeTruthy();
});
it("preserves old device on failed replacement and revokes old sessions on success", async () => {
  const a = await admin(),
    fresh = randomBytes(20),
    current = sid(await session("", "admin", a.id));
  await expect(atomic(() => enroll("owner", fresh, "invalid", true))).rejects.toThrow();
  expect((await who(current)).admin?.device).toBe(a.device);
  await atomic(() => enroll("owner", fresh, totp(fresh, Math.floor(Date.now() / 30000)), true));
  expect(await who(current)).toEqual({});
  expect((await one<Admin>(sql`select * from admins`))?.device).not.toBe(a.device);
});
it("honours permissions including CSV", async () => {
  const a = { ...(await admin()), role: "reviewer" };
  expect(can(a, "applications", "edit")).toBe(true);
  expect(can(a, "people")).toBe(false);
  await expect(manage(a, ["admin", "export", "applications"], {}, new FormData())).rejects.toThrow();
});
it("restricts domains, hashes and consumes the 15 minute single-use code", async () => {
  vi.stubEnv("ALLOWED_DOMAINS", "knit.ac.in");
  const email = "x.25204@knit.ac.in";
  expect(await login("magic", { email: "x@example.net" }, {}, "", "net")).toEqual({
    to: "/signin/code",
  });
  expect(await rows(sql`select * from jobs`)).toHaveLength(0);
  await login("magic", { email }, {}, "", "net");
  const job = await one<{ payload: string }>(sql`select payload from jobs`);
  const code = JSON.parse(open(job!.payload)).body.split(" is ")[1].split(".")[0];
  expect(JSON.stringify(await rows(sql`select * from challenges`))).not.toContain(code);
  const result = await login("redeem", { email, code }, {}, "", "net");
  expect((await who(sid(result.cookie!))).admin).toBeUndefined();
  expect((await login("redeem", { email, code }, {}, "", "net")).error).toBe(403);
  await login("magic", { email }, {}, "", "net");
  await rows(sql`update challenges set expires=now()`);
  expect((await login("redeem", { email, code }, {}, "", "net")).error).toBe(403);
  vi.unstubAllEnvs();
});
it("rejects stale, duplicate and overlapping applications and protects open rounds from purge", async () => {
  const r = await round(),
    u = await student(1);
  await expect(overlap(r.d, null)).rejects.toThrow();
  const args = ["apply", r.id, "new"],
    data = { version: version(r), role: "Events", q0: "Answer" };
  await expect(apply(args, { ...data, version: "stale" }, u)).rejects.toThrow();
  await atomic(() => apply(args, data, u));
  await expect(atomic(() => apply(args, data, u))).rejects.toThrow();
  await submitIdea({ title: "Title", concept: "Text" });
  await rows(sql`update records set created=now()-interval '181 days'`);
  expect(await purge(180, true)).toBe(1);
  expect(await purge()).toBe(1);
  expect(await list("applications")).toHaveLength(1);
  const app = (await list("applications"))[0];
  await atomic(() => studentAction(["withdraw", app.id], {}, u));
  expect((await get("applications", app.id))?.d.status).toBe("Withdrawn");
});
it("stores a tracking digest and keeps scheduled status linked", async () => {
  const e = await event(),
    u = await student(1);
  const code = await submitIdea({ title: "A", concept: "B" }, u);
  const i = (await list("ideas"))[0];
  expect(i.d.tracking).toBe(sign("idea:" + code));
  expect(i.owner).toBe(u.id);
  await manage(
    await admin(),
    ["admin", "save", "ideas", i.id, "1"],
    { status: "Scheduled", event: e.id, note: "News" },
    new FormData(),
  );
  expect((await get("ideas", i.id))?.parent).toBe(e.id);
});
it("serialises capacity, promotes waitlist, checks signed ticket and releases only after end", async () => {
  const e = await event(),
    users = [await student(1), await student(2)];
  const rr = await Promise.all(users.map((u) => atomic(() => register(e.id, u))));
  const index = rr.findIndex((i) => i.d.status === "Confirmed");
  expect(rr[1 - index].d.status).toBe("Waitlisted");
  await expect(atomic(() => register(e.id, users[index]))).rejects.toThrow();
  await atomic(() => cancel(rr[index].id, users[index]));
  const promoted = (await list("attendance"))[0],
    a = await admin();
  expect(promoted.d.status).toBe("Confirmed");
  const scan = (lookup: string) =>
    atomic(() => manage(a, ["admin", "scan", "attendance", e.id], { lookup }, new FormData()));
  await expect(scan(ticket(promoted) + "x")).rejects.toThrow();
  await scan(ticket(promoted));
  await expect(scan(promoted.d.roll)).rejects.toThrow();
  const release = () =>
    atomic(() => manage(a, ["admin", "release", "attendance", promoted.id, "3"], {}, new FormData()));
  await expect(release()).rejects.toThrow();
  await update(e, { ...e.d, ends: ago() });
  await release();
  expect((await get("attendance", promoted.id))?.d.certificate).toHaveLength(32);
});
it("limits mentor requests and queues changes", async () => {
  const u = await student(1),
    m = await add("mentors", { published: "yes", name: "Mentor", expertise: "Design", bio: "Founder" });
  const request = (slot = later()) => studentAction(["request", m.id], { slot, topic: "Idea" }, u);
  await request();
  await expect(request()).rejects.toThrow(/reserved/);
  const second = local(Date.now() + 7200000);
  await request(second);
  await expect(request(local(Date.now() + 10800000))).rejects.toThrow(/two open/);
  const r = (await list("requests"))[0];
  const a = await admin();
  await expect(
    atomic(() =>
      manage(
        a,
        ["admin", "save", "requests", r.id, "1"],
        { slot: second, status: "Rescheduled" },
        new FormData(),
      ),
    ),
  ).rejects.toThrow(/reserved/);
  await manage(
    a,
    ["admin", "save", "requests", r.id, "1"],
    { slot: later(), status: "Rescheduled" },
    new FormData(),
  );
  expect(await rows(sql`select id from jobs`)).toHaveLength(3);
});
it("withholds contact until acceptance and enforces moderation, deletion and blocking", async () => {
  const u = await student(1),
    v = await student(2);
  for (const p of [u, v])
    await community(
      "listing",
      "",
      { pitch: "Build", skills: "JS", interests: "Web", looking: "Team", published: "yes" },
      p,
    );
  await community("connect", v.id, {}, u);
  expect((await connections(u))[0].contact).toBeNull();
  await expect(community("accept", v.id, {}, u)).rejects.toThrow();
  await community("accept", u.id, {}, v);
  expect((await connections(u))[0].contact).toBe(v.email);
  await community("report", v.id, { reason: "Spam" }, u);
  expect(await list("reports")).toHaveLength(1);
  await community("block", v.id, {}, u);
  expect(await connections(v)).toHaveLength(0);
  await community("unlist", "", {}, v);
  expect(await list("profiles")).toHaveLength(1);
});
it("double opt in, queued broadcast and unsubscribe before delivery", async () => {
  const email = "a@example.org";
  await newsletter(["subscribe"], { email });
  let delivered = "";
  await work(async (l: Letter) => {
    delivered = l.body;
  });
  const parts = delivered.split("/newsletter/")[1].split("/");
  await newsletter(parts, {});
  await expect(newsletter(parts, {})).rejects.toThrow();
  const post = await add("posts", {
    title: "X",
    slug: "x",
    body: "Story",
    tags: "News",
    author: "Author",
    starts: ago(),
    published: "yes",
  });
  await manage(await admin(), ["admin", "send", "posts", post.id, "1"], {}, new FormData());
  const s = await one<{ id: string; secret: string }>(sql`select * from subscribers`);
  await newsletter(["remove", s!.id, sign("unsubscribe:" + s!.secret)], {});
  await work(async () => {
    throw Error();
  });
  expect(await one(sql`select * from jobs where state='Skipped'`)).toBeTruthy();
});
it("recovers abandoned mail, retries, redacts failures and rolls back unsaved mail", async () => {
  await expect(
    atomic(async () => {
      await mail("x@example.org", "Alert", "Secret");
      throw Error();
    }),
  ).rejects.toThrow();
  expect(await rows(sql`select * from jobs`)).toHaveLength(0);
  await mail("x@example.org", "Alert", "Private");
  for (let i = 0; i < 6; i++) {
    await rows(sql`update jobs set state='Sending',available=now()`);
    await work(async () => {
      throw Error("PII");
    });
  }
  const j = await one<{ state: string }>(sql`select * from jobs`);
  expect(j?.state).toBe("Failed");
  expect(JSON.stringify(j)).not.toMatch(/PII|Private|x@example/);
});
it("decodes, rotates, strips metadata, gates media before conditional 304 and cleans orphans", async () => {
  const bytes = await sharp({ create: { width: 900, height: 500, channels: 3, background: "yellow" } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const p = await photo(bytes);
  const meta = await sharp(join(root(), p.photo)).metadata();
  expect(meta.format).toBe("webp");
  expect(meta.exif).toBeUndefined();
  expect(meta.height).toBe(900);
  await expect(photo(Buffer.from("bad"))).rejects.toThrow();
  await expect(photo(Buffer.alloc(5242881))).rejects.toThrow();
  const huge = await sharp({ create: { width: 4001, height: 4000, channels: 3, background: "white" } })
    .png()
    .toBuffer();
  await expect(photo(huge)).rejects.toThrow();
  const e = await event(),
    a = await admin();
  const gallery = await add("gallery", { ...p, published: "yes" }, null, e.id);
  const view = (sid = "", headers = {}) =>
    serve(new Request("http://localhost", { headers }), p.thumb, sid);
  expect((await view()).status).toBe(404);
  expect((await view(sid(await session("", "pending", a.id)))).status).toBe(404);
  expect((await view(sid(await session("", "admin", a.id)))).headers.get("cache-control")).toContain(
    "no-store",
  );
  await update(e, { ...e.d, ends: ago() });
  const h = (await view()).headers;
  expect(h.get("cache-control")).toContain("300");
  const headers = { "If-None-Match": h.get("etag")! };
  expect((await view("", headers)).status).toBe(304);
  expect((await view("", { "If-Modified-Since": h.get("last-modified")! })).status).toBe(304);
  await update(gallery, { ...gallery.d, published: "" });
  expect((await view("", headers)).status).toBe(404);
  await rows(sql`delete from records where kind='gallery'`);
  expect(await cleanup(true)).toBeGreaterThanOrEqual(2);
  await access(join(root(), p.photo));
  await cleanup();
  await expect(access(join(root(), p.photo))).rejects.toThrow();
});
it("rejects spoofed documents and serves validated files only in published categories", async () => {
  await expect(pdf(new File(["bad"], "bad.pdf", { type: "application/pdf" }))).rejects.toThrow();
  const doc = await PDFDocument.create();
  doc.addPage();
  const name = await pdf(
    new File([new Uint8Array(await doc.save())], "a.pdf", { type: "application/pdf" }),
  );
  const c = await add("categories", { name: "Docs", published: "" });
  await add("resources", { title: "Doc", type: "Other", pdf: name, published: "yes" }, null, c.id);
  const read = () => serve(new Request("http://localhost"), name, "");
  expect((await read()).status).toBe(404);
  await update(c, { ...c.d, published: "yes" });
  expect((await read()).status).toBe(200);
  expect((await read()).headers.get("cache-control")).toContain("no-store");
});
it("guards demo and makes repeated seeding safe", async () => {
  vi.stubEnv("ORIGIN", "https://example.org");
  await expect(demo()).rejects.toThrow();
  vi.unstubAllEnvs();
  await demo(true);
  await demo(true);
  expect(await list("events")).toHaveLength(1);
});
it("round trips a live dump plus media, checks retention, confirmation, traversal, integrity and listener", async () => {
  const dest = join(dir, "backups"),
    name = randomUUID().replaceAll("-", "") + ".webp";
  await backup(dest, 1);
  await writeFile(join(root(), name), "image");
  const r = await event(),
    u = await student(1);
  await session("", "student", u.id);
  const path = await backup(dest, 1);
  await expect(backup(root())).rejects.toThrow();
  await expect(restore(path, "NO", dest)).rejects.toThrow();
  const server = createServer((s) => s.end());
  await new Promise<void>((resolve) =>
    server.listen(Number(process.env.PORT || 3000), "127.0.0.1", resolve),
  );
  await expect(restore(path, "RESTORE", dest)).rejects.toThrow();
  server.close();
  const b = await readFile(path),
    bad = join(dir, "bad.knit");
  expect(b.subarray(0, 8).toString()).toBe("KNITENC1");
  b[b.length - 1] ^= 1;
  await writeFile(bad, b);
  await expect(restore(bad, "RESTORE", dest)).rejects.toThrow();
  b.write("../evil", 0);
  await writeFile(bad, b);
  await expect(restore(bad, "RESTORE", dest)).rejects.toThrow();
  await rows(sql`delete from records`);
  await rm(join(root(), name));
  const before = await restore(path, "RESTORE", dest);
  expect(before).toContain("before-restore");
  expect(await get("events", r.id)).toBeDefined();
  expect(await readFile(join(root(), name), "utf8")).toBe("image");
  expect(await rows(sql`select * from sessions`)).toHaveLength(0);
});
it("confines challenge lifetimes and refuses non-staff and inactive sessions", async () => {
  const a = await admin(),
    p = sid(await session("", "pending", a.id)),
    s = sid(await session("", "admin", a.id));
  const times = await rows<{ kind: string; seconds: number }>(
    sql`select kind,round(extract(epoch from expires-now()))::int seconds from sessions`,
  );
  expect(times.find((i) => i.kind === "pending")!.seconds).toBeCloseTo(300, -1);
  expect(times.find((i) => i.kind === "admin")!.seconds).toBeCloseTo(14400, -1);
  await rows(sql`update admins set active=false`);
  expect((await who(p)).pending).toBeUndefined();
  expect((await who(s)).admin).toBeUndefined();
});
it("carries scheduled windows through explicit closure and result validation", async () => {
  const a = await admin();
  const r = await round();
  const transition = (n: string) =>
    atomic(() => manage(a, ["admin", "transition", "rounds", r.id, n], {}, new FormData()));
  await transition("1");
  await expect(transition("2")).rejects.toThrow();
  const closed = (await get("rounds", r.id))!;
  await update(closed, { ...closed.d, results: "Released" });
  await transition("3");
  expect((await get("rounds", r.id))!.d.state).toBe("Results released");
});
it("restricts category order to a complete, unique list", async () => {
  const a = await admin(),
    first = await add("categories", { name: "First" }),
    second = await add("categories", { name: "Second" });
  const form = new FormData();
  form.append("item", second.id);
  const order = () => atomic(() => manage(a, ["admin", "order", "categories"], {}, form));
  await expect(order()).rejects.toThrow();
  form.append("item", first.id);
  await order();
  expect((await list("categories"))[0].id).toBe(second.id);
});
it("permits view-only media preview only for matching resources and repairs a lost thumbnail", async () => {
  const f = await photo(await readFile("public/knit.webp"), true);
  const i = await add("people", {
    ...f,
    group: "Team",
    name: "Member",
    post: "Lead",
    branch: "CSE",
    year: "2",
    published: "",
  });
  const a = await admin(),
    s = sid(await session("", "admin", a.id));
  await rows(sql`update admins set role='reviewer'`);
  expect((await serve(new Request("http://localhost"), f.photo, s)).status).toBe(404);
  await rows(sql`update admins set grants='{"people":["view"]}'::jsonb`);
  expect((await serve(new Request("http://localhost"), f.photo, s)).status).toBe(200);
  await rm(join(root(), f.thumb));
  expect(await cleanup(false, true)).toBe(1);
  expect((await get("people", i.id))!.d.thumb).not.toBe(f.thumb);
  expect(await cleanup(false, true)).toBe(0);
});
it("ignores wrong signed unsubscribe capability and accepts one-click mail client POST", async () => {
  const { POST } = await import("../app/unsubscribe/route");
  const sub = (await one<{ id: string }>(
    sql`insert into subscribers(email,secret,confirmed) values('test@example.org','private',true) returning id`,
  ))!;
  const post = (proof: string) =>
    POST(
      new Request("https://example.org/unsubscribe?id=" + sub.id + "&proof=" + proof, {
        method: "POST",
        body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
      }),
    );
  expect((await post(token())).status).toBe(403);
  expect((await post(sign("unsubscribe:private"))).status).toBe(204);
  expect(await one(sql`select * from subscribers`)).toBeUndefined();
});
it("verifies a successful manual roll check-in and rejects waitlisted rolls", async () => {
  const a = await admin(),
    e = await event();
  await register(e.id, await student(1));
  await register(e.id, await student(2));
  const scan = (lookup: string) =>
    atomic(() => manage(a, ["admin", "scan", "attendance", e.id], { lookup }, new FormData()));
  await expect(scan("ROLL2")).rejects.toThrow();
  await scan("roll1");
  expect((await list("attendance"))[0].d.status).toBe("Attended");
});
it("skips optional mail without SMTP and confirms applicants by default when configured", async () => {
  vi.stubEnv("SMTP_HOST", "");
  await mail("x@example.org", "Alert", "Body");
  expect(await rows(sql`select * from jobs`)).toHaveLength(0);
  vi.unstubAllEnvs();
  const r = await round();
  await apply(
    ["apply", r.id, "new"],
    { role: "Events", version: version(r), q0: "OK" },
    await student(3),
  );
  expect(await rows(sql`select * from jobs where category='Application received'`)).toHaveLength(1);
});
it("moderation suspension hides listings, even if a prior connection exists", async () => {
  const a = await admin(),
    u = await student(1),
    v = await student(2);
  await community(
    "listing",
    "",
    { pitch: "Build", skills: "C", interests: "JS", looking: "Team", published: "yes" },
    v,
  );
  await community("report", v.id, { reason: "Abuse" }, u);
  const report = (await list("reports"))[0];
  await manage(
    a,
    ["admin", "save", "reports", report.id, "1"],
    { status: "Suspend listing", note: "reviewed" },
    new FormData(),
  );
  expect(await connections(u)).toHaveLength(0);
});
it("keeps earlier codes usable once, with strict address caps on a single network", async () => {
  const email = "student@example.org";
  for (let i = 0; i < 5; i++) await atomic(() => login("magic", { email }, {}, "", "one"));
  const jobs = await rows<{ payload: string }>(sql`select payload from jobs order by id`);
  expect(jobs).toHaveLength(4);
  const code = JSON.parse(open(jobs[0].payload)).body.split(" is ")[1].split(".")[0];
  const redeem = (value: string, ip: string) =>
    atomic(() => login("redeem", { email, code: value }, {}, "", ip));
  const both = await Promise.all([redeem(code, "one"), redeem(code, "one")]);
  expect(both.filter((r) => r.cookie)).toHaveLength(1);
  expect(await rows(sql`select * from challenges`)).toHaveLength(3);
  for (let i = 0; i < 10; i++) await redeem("invalid", "one");
  expect((await redeem("invalid", "one")).error).toBe(429);
});
it("enforces both check-in boundaries and permits an audited undo only before release", async () => {
  const e = await event(),
    a = await admin(),
    reg = await register(e.id, await student(1));
  const run = (action: string, key: string, rev: string, actor = a) =>
    atomic(() =>
      manage(actor, ["admin", action, "attendance", key, rev], { lookup: reg.d.roll }, new FormData()),
    );
  const scan = () => run("scan", e.id, "");
  const start = Date.parse(e.d.starts + ":00+05:30"),
    end = Date.parse(e.d.ends + ":00+05:30");
  const clock = vi.spyOn(Date, "now");
  try {
    for (const t of [start - 30 * 86400000, start - 7200001, end + 7200000]) {
      clock.mockReturnValue(t);
      await expect(scan()).rejects.toThrow(/window/);
    }
    clock.mockReturnValue(start - 7200000);
    await scan();
    await expect(run("undo", reg.id, "2", { ...a, grants: { attendance: ["view"] } })).rejects.toThrow();
    await run("undo", reg.id, "2");
    const saved = (await get("attendance", reg.id))!;
    expect(saved.d.status).toBe("Confirmed");
    expect(saved.d.checked).toBeUndefined();
    expect(
      await rows(
        sql`select * from activity where staff=${a.id} and section='attendance' and action='undo'`,
      ),
    ).toHaveLength(1);
    clock.mockReturnValue(end + 7199999);
    const volunteer = { ...a, role: "gate", grants: {} };
    await run("scan", e.id, "", volunteer);
    await expect(run("release", reg.id, "4", volunteer)).rejects.toThrow(
      "Only directors can release certificates.",
    );
    await run("release", reg.id, "4");
    await expect(run("undo", reg.id, "5")).rejects.toThrow(/certificate/);
    expect((await get("attendance", reg.id))!.d.certificate).toBeTruthy();
  } finally {
    clock.mockRestore();
  }
});
it("delete-student previews, requires confirmation and removes only matching data and queued mail", async () => {
  const u = await student(1),
    v = await student(2),
    e = await event();
  await update(e, { ...e.d, starts: later(), ends: local(Date.now() + 7200000) });
  await register(e.id, u);
  const next = await register(e.id, v);
  await add(
    "reports",
    { name: "Test", details: "Profile", reason: "Issue", status: "Open" },
    v.id,
    null,
    u.id,
  );
  await add("connections", { status: "Pending" }, u.id, null, v.id);
  await submitIdea({ email: u.email, title: "Pitch", concept: "Idea" });
  await login("magic", { email: u.email }, {}, "", "net");
  await newsletter(["subscribe"], { email: u.email });
  await session("", "student", u.id);
  await rows(sql`update jobs set state='Sending' where category='Student sign-in'`);
  const run = (input?: string) =>
    spawnSync(
      process.execPath,
      ["--import", "tsx", "cli.ts", "delete-student", u.email, ...(input ? [] : ["--dry-run"])],
      { input: input || "", encoding: "utf8" },
    );
  const preview = run();
  expect(preview.status, preview.stderr).toBe(0);
  expect(preview.stdout).toContain("Would delete");
  expect(run("no\n").status).not.toBe(0);
  expect(await list("attendance")).toHaveLength(2);
  expect(await rows(sql`select * from students`)).toHaveLength(2);
  const done = run(u.email + "\n");
  expect(done.status, done.stderr).toBe(0);
  expect(await rows(sql`select * from students`)).toEqual([v]);
  expect(
    await rows(sql`select * from records where owner=${u.id} or peer=${u.id} or d->>'email'=${u.email}`),
  ).toHaveLength(0);
  for (const table of ["sessions", "challenges", "subscribers"])
    expect(await rows(sql`select * from ${sql.identifier(table)}`)).toHaveLength(0);
  expect((await get("attendance", next.id))?.d.status).toBe("Confirmed");
  const letters = (
    await rows<{ payload: string }>(sql`select payload from jobs where payload is not null order by id`)
  ).map((j) => JSON.parse(open(j.payload)));
  expect(letters.map((l) => l.to)).toEqual([v.email, v.email]);
  expect(letters[1].ticket).toBe(ticket(next));
});
it("throttles each confirmation by recipient without exposing delivery or breaking tracking", async () => {
  const email = "Reader@example.org";
  const codes = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      atomic(() =>
        submitIdea({ title: "Event", concept: "Details", email: i % 2 ? email : email.toLowerCase() }),
      ),
    ),
  );
  expect(new Set(codes).size).toBe(5);
  expect(await list("ideas")).toHaveLength(5);
  const subscribe = (to: string) => atomic(() => newsletter(["subscribe"], { email: to }));
  const message = await subscribe(email);
  for (let i = 0; i < 2; i++) expect(await subscribe(email)).toBe(message);
  const previous = await one(sql`select secret from subscribers`);
  expect(await subscribe(email.toLowerCase())).toBe(message);
  expect.soft(await one(sql`select secret from subscribers`)).toEqual(previous);
  for (const category of ["Idea received", "Confirm your subscription"])
    expect.soft(await rows(sql`select id from jobs where category=${category}`)).toHaveLength(3);
  await rows(sql`update buckets set expires=now()`);
  await rows(sql`update subscribers set confirmed=true`);
  expect(await subscribe(email)).toBe(message);
  expect(await subscribe("other@example.org")).toBe(message);
  expect(await rows(sql`select id from jobs where category='Confirm your subscription'`)).toHaveLength(
    4,
  );
});
it("fills added capacity in waitlist order and sends each promoted ticket once", async () => {
  const a = await admin(),
    e = await event();
  const regs = [];
  for (let n = 1; n <= 4; n++) regs.push(await atomic(async () => register(e.id, await student(n))));
  await rows(sql`update records set created=now() where kind='attendance'`);
  const save = (capacity: string, rev: string) =>
    atomic(() =>
      manage(
        a,
        ["admin", "save", "events", e.id, rev],
        { ...e.d, venue: "Hall", description: "Pitch workshop", slug: "pitch", capacity },
        new FormData(),
      ),
    );
  await save("3", "1");
  expect((await list("attendance")).map((i) => i.d.status)).toEqual([
    "Confirmed",
    "Confirmed",
    "Confirmed",
    "Waitlisted",
  ]);
  await expect(save("2", "2")).rejects.toThrow(/enough seats/);
  await save("3", "2");
  const tickets = async () =>
    (
      await rows<{ payload: string }>(
        sql`select payload from jobs where category='Registration confirmed' order by id`,
      )
    ).map((j) => JSON.parse(open(j.payload)).ticket);
  expect(await tickets()).toEqual(regs.slice(0, 3).map(ticket));
  await save("8", "3");
  expect(await tickets()).toEqual(regs.map(ticket));
  expect((await get("attendance", regs[3].id))?.d.status).toBe("Confirmed");
});
async function codeFor(email: string, ip = "net") {
  await atomic(() => login("magic", { email }, {}, "", ip));
  const job = await one<{ payload: string }>(
    sql`select payload from jobs where category='Student sign-in' order by id desc limit 1`,
  );
  return JSON.parse(open(job!.payload)).body.split(" is ")[1].split(".")[0] as string;
}
it("binds KNIT identity to verified email, protects roll and refreshes years and audited offsets", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-07-01"));
  try {
    const email = "Md.Sohil.25204@knit.ac.in";
    const redeem = async (address: string) => {
      const code = await codeFor(address);
      return atomic(() => login("redeem", { email: address, code }, {}, "", "net"));
    };
    const key = sid((await redeem(email)).cookie!);
    const read = async () => (await who(key)).student!;
    const student = await read();
    expect(student).toMatchObject({ roll: "25204", branch: "CSE", program: "B.Tech", year: 1 });
    await studentAction(
      ["profile"],
      { name: "Student", roll: "258101", branch: "IT", year: "4" },
      student,
    );
    clock.mockReturnValue(Date.parse("2026-12-01"));
    expect(await read()).toMatchObject({ name: "Student", roll: "25204", branch: "CSE", year: 2 });
    expect((await one<Student>(sql`select * from students`))?.year).toBeNull();
    expect((await redeem("other.25204@knit.ac.in")).error).toBe(403);
    expect(await rows(sql`select * from students`)).toHaveLength(1);
    const council = await admin();
    const change = (actor: Admin, offset: string) =>
      atomic(() =>
        manage(actor, ["admin", "offset", "students", student.id], { offset }, new FormData()),
      );
    await expect(
      change({ ...council, role: "editor", grants: { students: ["view", "edit"] } }, "-1"),
    ).rejects.toThrow();
    await expect(change(council, "-5")).rejects.toThrow();
    const reg = await register((await event()).id, await read());
    expect(reg.d.year).toBe("2");
    await change(council, "-1");
    expect((await read()).year).toBe(1);
    const exported = (await manage(
      council,
      ["admin", "export", "attendance"],
      {},
      new FormData(),
    )) as Response;
    expect(await exported.text()).toContain('"CSE","2","1"');
    expect(await rows(sql`select * from activity where section='students'`)).toHaveLength(1);
    await change(council, "0");
    clock.mockReturnValue(Date.parse("2030-12-01"));
    const alumni = await read();
    expect(alumni.alumni).toBe(true);
    expect((await redeem(email)).cookie).toBeTruthy();
    await expect(register(reg.parent!, alumni)).rejects.toThrow(/Alumni/);
    await expect(apply([], {}, alumni)).rejects.toThrow(/Alumni/);
    await expect(community("listing", "", {}, alumni)).rejects.toThrow(/Alumni/);
    expect((await get("attendance", reg.id))!.d.year).toBe("2");
  } finally {
    clock.mockRestore();
  }
});
it("checks domains again at redemption and never falls back for malformed KNIT rolls", async () => {
  const external = "reader@example.org";
  const code = await codeFor(external);
  vi.stubEnv("ALLOWED_DOMAINS", "knit.ac.in");
  try {
    for (const email of [external, "a.25004@knit.ac.in", "a.258701@knit.ac.in", "a.99204@knit.ac.in"]) {
      expect(await login("magic", { email }, {}, "", "net")).toEqual({ to: "/signin/code" });
      expect((await login("redeem", { email, code }, {}, "", "net")).error).toBe(403);
    }
    expect(await rows(sql`select * from jobs`)).toHaveLength(1);
    expect(await rows(sql`select * from students`)).toHaveLength(0);
  } finally {
    vi.unstubAllEnvs();
  }
});
it("separates student budgets on a shared network and keeps anonymous budgets shared", async () => {
  const { submissionAllowed } = await import("../lib/auth");
  const first = await student(1),
    second = await student(2);
  const left = sid(await session("", "student", first.id)),
    right = sid(await session("", "student", second.id));
  for (const name of ["apply", "register", "request", "connect", "report"]) {
    const ok = (cookie: string) => submissionAllowed(name, "campus", cookie, 1);
    expect(await ok(left)).toBe(true);
    expect(await ok(left)).toBe(false);
    expect(await ok(right)).toBe(true);
  }
  expect(await submissionAllowed("idea", "campus", left, 1)).toBe(true);
  expect(await submissionAllowed("idea", "campus", right, 1)).toBe(false);
});
it("one network cannot exhaust another's sign-in attempts and grouped codes remain single use", async () => {
  const email = "student.25204@knit.ac.in";
  for (let i = 0; i < 30; i++) {
    expect(await login("magic", { email }, {}, "", "other")).toEqual({ to: "/signin/code" });
    await login("redeem", { email, code: "BAD" }, {}, "", "other");
  }
  const code = await codeFor(email, "campus");
  expect(await rows(sql`select id from jobs`)).toHaveLength(5);
  expect(code).toMatch(/^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){2}$/);
  const redeem = (value: string) =>
    atomic(() => login("redeem", { email, code: value }, {}, "", "campus"));
  expect((await redeem(code.toLowerCase().replaceAll("-", " "))).cookie).toBeTruthy();
  expect((await redeem(code)).error).toBe(403);
  for (let i = 0; i < 24; i++) await login("magic", { email }, {}, "", "network" + i);
  expect(await rows(sql`select id from jobs`)).toHaveLength(20);
});
it("fails an expired sixth delivery lease without sending or stealing an active lease", async () => {
  await mail("test@example.org", "First", "Body");
  await mail("test@example.org", "Second", "Body");
  await rows(
    sql`update jobs set state='Sending',attempts=6, available=case when category='First' then now() else now()+interval '1 hour' end`,
  );
  const send = vi.fn();
  await work(send);
  expect(send).not.toHaveBeenCalled();
  expect(await rows(sql`select attempts,state from jobs order by id`)).toEqual([
    { attempts: 6, state: "Failed" },
    { attempts: 6, state: "Sending" },
  ]);
});
it("checks record shapes on insert, update and every list and get", async () => {
  await expect(add("events", { title: "Missing fields" })).rejects.toThrow(/Invalid events/);
  await expect(add("unknown", {})).rejects.toThrow(/Unknown/);
  const item = await event();
  await expect(update(item, { ...item.d, capacity: "many" })).rejects.toThrow(/capacity/);
  await rows(sql`update records set d=jsonb_set(d,'{title}','123') where id=${item.id}`);
  await expect(get("events", item.id)).rejects.toThrow(/title/);
  await expect(list("events")).rejects.toThrow(/title/);
});
it("blocks invalid enum values even in direct SQL", async () => {
  for (const [kind, data] of [
    ["events", { mode: "Free" }],
    ["ideas", { status: "Fake" }],
    ["people", { group: "Other" }],
    ["rounds", { state: "Maybe" }],
  ] as const)
    await expect(
      pool.query("insert into records(kind,d) values ($1,$2)", [kind, data]),
    ).rejects.toMatchObject({ code: "23514" });
});
it("caches only published anonymous lists and invalidates after committed writes", async () => {
  const { publicPage } = await import("../lib/public-cache");
  const draft = await add("people", {
    group: "Professor in charge",
    name: "Private",
    post: "Chair",
    published: "",
  });
  expect((await publicPage("/team", false))!.lists.people).toHaveLength(0);
  expect(await publicPage("/team", true)).toBeUndefined();
  expect(await publicPage("/admin/people", false)).toBeUndefined();
  const shown = await update(draft, { ...draft.d, published: "yes" });
  const first = (await publicPage("/team", false))!;
  expect(first.lists.people.map((person) => person.id)).toEqual([draft.id]);
  expect(await publicPage("/team", false)).toBe(first);
  await atomic(() => update(shown, draft.d));
  expect((await publicPage("/team", false))!.lists.people).toHaveLength(0);
  const category = await add("categories", { name: "Private", published: "" });
  await add(
    "resources",
    { title: "Hidden", type: "Other", link: "https://example.org", published: "yes" },
    null,
    category.id,
  );
  expect((await publicPage("/resources", false))!.lists.resources).toHaveLength(0);
  await add("posts", {
    title: "Tomorrow",
    slug: "tomorrow",
    author: "A",
    tags: "tag",
    body: "Private",
    starts: later(),
    published: "yes",
  });
  expect((await publicPage("/blog", false))!.lists.posts).toHaveLength(0);
});
it("doctor verifies local SMTP, migrations and backup age and redacts invalid settings", async () => {
  const dest = join(dir, "diagnostics");
  await backup(dest);
  const smtp = createServer((socket) => {
    socket.write("220 local ready\r\n");
    socket.on("data", (data) => {
      if (data.toString().includes("QUIT")) socket.end("221 bye\r\n");
      else socket.write("250 hello\r\n");
    });
  });
  await new Promise<void>((resolve) => smtp.listen(0, "127.0.0.1", resolve));
  const address = smtp.address();
  if (!address || typeof address === "string") throw Error();
  const run = (extra: Record<string, string>) =>
    new Promise<{ ok: boolean; output: string }>((resolve) => {
      execFile(
        process.execPath,
        ["--import", "tsx", "cli.ts", "doctor"],
        {
          env: {
            ...process.env,
            BACKUP_DIR: dest,
            SMTP_HOST: "127.0.0.1",
            SMTP_FROM: "test@example.org",
            SMTP_PLAIN: "1",
            SMTP_PORT: String(address.port),
            ...extra,
          },
        },
        (error, stdout, stderr) => resolve({ ok: !error, output: stdout + stderr }),
      );
    });
  try {
    const result = await run({});
    expect(result.ok, result.output).toBe(true);
    expect(result.output.match(/^PASS /gm)).toHaveLength(7);
    const bad = await run({
      SECRET_KEY: "private-marker",
      SMTP_HOST: "",
      ROLL_EXAMPLE: "99999",
      BACKUP_DIR: join(dir, "absent"),
    });
    expect(bad.ok).toBe(false);
    expect(bad.output).not.toContain("private-marker");
    for (const label of ["Environment", "Roll", "SMTP", "Backup"])
      expect(bad.output).toContain("FAIL " + label);
  } finally {
    smtp.close();
  }
});

it("blocks new registrations at the deadline even before the event starts", async () => {
  const e = await event();
  const u = await student(1);
  await update(e, {
    ...e.d,
    starts: later(),
    ends: local(Date.now() + 7200000),
    registerUntil: local(),
  });
  await expect(atomic(() => register(e.id, u))).rejects.toThrow("Registration is closed.");
});

it("keeps pitches private, handles revisions and enforces referral consent", async () => {
  const u = await student(1),
    v = await student(2),
    a = { ...(await admin()), role: "reviewer" };
  const data = {
    title: "Orbit",
    problem: "Queues",
    solution: "Slots",
    audience: "Clinics",
    stage: "Pilot",
    team: "Solo",
    support: "Testing",
  };
  await studentAction(["pitch"], data, u);
  const p = (await list("pitches"))[0];
  expect(p.owner).toBe(u.id);
  expect(can({ ...a, role: "editor" }, "pitches")).toBe(false);
  await expect(studentAction(["pitch", p.id, "1"], data, v)).rejects.toThrow();
  await expect(studentAction(["pitch"], data, u)).rejects.toThrow();
  const review = (status: string) =>
    manage(
      a,
      ["admin", "save", "pitches", p.id, "1"],
      { status, note: "More detail", internal: "Private" },
      new FormData(),
    );
  await expect(review("Referred to IISF")).rejects.toThrow();
  await review("Changes requested");
  await studentAction(["pitch", p.id, "2"], { ...data, referral: "yes" }, u);
  const updated = (await get("pitches", p.id))!;
  expect(updated.d.internal).toBe("Private");
  expect(updated.d.status).toBe("Submitted");
  await studentAction(["pitch", p.id, "3", "withdraw"], {}, u);
  expect((await get("pitches", p.id))?.d.status).toBe("Withdrawn");
});

it("issues individual tickets only when a team fills and serialises the last slot", async () => {
  const e = await event(),
    a = await student(1),
    b = await student(2),
    c = await student(3);
  await update(e, {
    ...e.d,
    starts: later(),
    ends: local(Date.now() + 7200000),
    teamSize: "2",
    capacity: "2",
  });
  const act = (op: string, data: Record<string, string>, u: Student) =>
    atomic(() => studentAction(["squad", e.id, op], data, u));
  await expect(register(e.id, a)).rejects.toThrow();
  await act("create", { team: "Kites" }, a);
  const code = (await list("rosters"))[0].d.code;
  expect(await list("attendance")).toHaveLength(0);
  await expect(act("join", { code }, a)).rejects.toThrow();
  const results = await Promise.allSettled([act("join", { code }, b), act("join", { code }, c)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const tickets = await list("attendance");
  expect(tickets).toHaveLength(2);
  expect(tickets[0].d.team).toBe("Kites");
  expect(tickets[0].d.ticket).not.toBe(tickets[1].d.ticket);
  expect(await list("rosters")).toHaveLength(0);
  await expect(cancel(tickets[0].id, a)).rejects.toThrow();
});

it("restricts analytics to directors and separates check-ins from unique attendees", async () => {
  const { report } = await import("../lib/analytics");
  const a = await admin(),
    u = await student(1);
  expect(can(a, "analytics")).toBe(true);
  expect(can({ ...a, role: "reviewer" }, "analytics")).toBe(false);
  expect(can({ ...a, role: "editor" }, "analytics")).toBe(false);
  for (let n = 0; n < 2; n++) {
    const e = await event();
    const t = await register(e.id, u);
    await update(t, { ...t.d, status: "Attended", checked: local() });
    await update(e, { ...e.d, ends: ago() });
  }
  const r = await report("all");
  expect(r.stats.unique_people).toBe(1);
  expect(r.stats.visits).toBe(2);
  expect(r.stats.admitted).toBe(2);
  expect(r.events).toHaveLength(2);
});

it("integrates private report drafts, publication, editing, permissions and removal with event saves", async () => {
  const { publicReport, decodeReport, reportSections } = await import("../lib/event-report");
  const a = await admin();
  const e = await add("events", {
    title: "Completed event", slug: "completed-event", venue: "Hall", description: "Talk",
    starts: local(Date.now() - 7200000), ends: ago(), mode: "None", published: "yes",
  });
  const save = (item: typeof e, fields: Record<string, string>, staff = a) =>
    atomic(() => manage(staff, ["admin", "save", "events", item.id, String(item.revision)],
      {...item.d, ...fields}, new FormData()));
  const reload = async () => (await get("events", e.id))!;
  await save(e, {reportEdit: "yes", report_participants: "120", report_highlights: "Public workshop"});
  const draft = await reload();
  expect(reportSections(decodeReport(draft.d)!)).toContainEqual({title: "Participants", type: "stat", body: "120"});
  expect(publicReport(draft.d, local())).toBeUndefined();
  // Legacy/base editing does not erase the draft or accept a forged encoded report.
  await save(draft, {title: "Renamed", report: JSON.stringify({published: true, summary: "forged"})});
  const kept = await reload();
  expect(kept.d.report).toBe(draft.d.report);
  await expect(save(draft, {reportEdit: "yes"})).rejects.toMatchObject({ status: 409 });
  await expect(save(kept, {reportEdit: "yes", reportPublished: "yes", report_summary: "Unauthorized"}, {...a, role: "gate"})).rejects.toThrow();
  await expect(save(kept, {reportEdit: "yes", reportPublished: "yes", report_participants: "20–10"})).rejects.toMatchObject({ status: 400 });
  await save(kept, {reportEdit: "yes", reportPublished: "yes", report_participants: "120", report_results: "Winner | Team A"});
  const published = await reload();
  expect(reportSections(publicReport(published.d, local())!)).toContainEqual({title: "Results and recognition", type: "list", body: "Winner | Team A"});
  await save(published, {published: ""});
  expect(publicReport((await reload()).d, local())).toBeUndefined();
  const hidden = await reload();
  await save(hidden, {published: "yes", reportEdit: "yes"});
  expect((await reload()).d.report).toBeUndefined();
  const upcoming = await event();
  await expect(save(upcoming, {reportEdit: "yes", reportPublished: "yes", report_summary: "Not yet"})).rejects.toMatchObject({status: 400});
});
it("saves flexible layouts in form order, preserves legacy data and allows an empty layout", async () => {
  const { publicReport, decodeReport, reportSections } = await import("../lib/event-report");
  const a = await admin();
  const e = await add("events", {
    title: "Flexible event", slug: "flexible-event", venue: "Hall", description: "Talk",
    starts: local(Date.now() - 7200000), ends: ago(), mode: "None", published: "yes",
    report: JSON.stringify({published: true, summary: "Old overview", participants: "120"}),
  });
  const old = decodeReport(e.d)!;
  const sections = reportSections(old);
  const save = (item: typeof e, fields: Record<string, string>, rows: typeof sections, staff = a) => {
    const form = new FormData();
    for (const row of rows) {
      form.append("reportSectionTitle", row.title);
      form.append("reportSectionType", row.type);
      form.append("reportSectionBody", row.body);
    }
    return atomic(() => manage(staff, ["admin", "save", "events", item.id, String(item.revision)], {
      ...item.d, reportEdit: "yes", reportLayout: "sections", ...fields,
    }, form));
  };
  const reload = async () => (await get("events", e.id))!;
  const changed = [
    {title: "Champions", type: "list" as const, body: "Team A"},
    ...sections.reverse(),
  ];
  await save(e, {}, changed);
  const draft = await reload();
  expect(reportSections(decodeReport(draft.d)!)).toEqual(changed);
  expect(publicReport(draft.d, local())).toBeUndefined();
  await expect(save(e, {}, [])).rejects.toMatchObject({status: 409});
  await expect(save(draft, {}, [], {...a, role: "gate"})).rejects.toThrow();
  await save(draft, {reportPublished: "yes"}, changed);
  const published = await reload();
  expect(reportSections(publicReport(published.d, local())!)).toEqual(changed);
  await save(published, {}, []);
  const empty = await reload();
  expect(reportSections(decodeReport(empty.d)!)).toEqual([]);
  expect(publicReport(empty.d, local())).toBeUndefined();
});

it("requires a valid council address when saving contact settings", () => {
  expect(() => validate("contact", {}, [])).toThrow(/Council email/);
  expect(() => validate("contact", { email: "bad" }, [])).toThrow();
  expect(validate("contact", { email: "team@example.org" }, []).email).toBe("team@example.org");
});
it("keeps renamed tickets current and stops promotions at the deadline", async () => {
  const e = await event(),
    u = await student(1),
    v = await student(2),
    a = await admin();
  const first = await register(e.id, u),
    waiting = await register(e.id, v);
  await atomic(() =>
    manage(
      a,
      ["admin", "save", "events", e.id, "1"],
      { ...e.d, slug: "talk", title: "New title", registerUntil: local(), capacity: "2" },
      new FormData(),
    ),
  );
  await atomic(() => cancel(first.id, u));
  const row = await get("attendance", waiting.id);
  expect(row?.d.title).toBe("New title");
  expect(row?.d.status).toBe("Waitlisted");
  await update(e, { ...e.d, starts: local() });
  await expect(register(e.id, u)).rejects.toThrow(/closed/);
});
it("serializes simultaneous requests for one mentor slot", async () => {
  const m = await add("mentors", {
    published: "yes",
    name: "Mentor",
    expertise: "Design",
    bio: "Founder",
  });
  const slot = later();
  const results = await Promise.allSettled(
    [await student(1), await student(2)].map((u) =>
      atomic(() => studentAction(["request", m.id], { slot, topic: "Idea" }, u)),
    ),
  );
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(await list("requests")).toHaveLength(1);
});

it("paginates filtered records without leaking tracking codes or truncating exports", async () => {
  const { adminPage, exportRows } = await import("../lib/admin-page");
  await rows(
    sql`insert into records(kind,d,created) select 'ideas',jsonb_build_object('title','Entry '||n,'concept','100%_Ready','email','','tracking','private-'||n,'status','Received'),'2026-01-01 19:00:00+00'::timestamptz from generate_series(1,123) n`,
  );
  const filter = { q: "%_ready", date: "2026-01-02", status: "Received" };
  const first = await adminPage("ideas", filter, false);
  expect(first.total).toBe(123);
  expect(first.items).toHaveLength(60);
  expect(first.statuses).toEqual(["Received"]);
  const last = await adminPage("ideas", { ...filter, page: "999" }, false);
  expect(last.page).toBe(3);
  expect(last.items).toHaveLength(3);
  expect(first.items[0].d.title).toBe("Entry 123");
  expect((await adminPage("ideas", { q: "private-" }, false)).total).toBe(0);
  expect(await exportRows("ideas", filter, [])).toHaveLength(123);
  expect(await exportRows("ideas", filter, [last.items[0].id])).toHaveLength(1);
});
it("keeps event and round statuses aligned with the editor", async () => {
  const { adminPage } = await import("../lib/admin-page");
  const { state } = await import("../lib/catalog");
  for (const item of [await event(), await round()]) {
    const result = await adminPage(item.kind, { status: state(item) }, false);
    expect(result.statuses).toEqual([state(item)]);
    expect(result.items[0].id).toBe(item.id);
  }
});
it("queues encrypted newsletter batches once and excludes unconfirmed recipients", async () => {
  await rows(
    sql`insert into subscribers(email,secret,confirmed) select n||'@example.org','secret-'||n,n<=205 from generate_series(1,206) n`,
  );
  const post = await add("posts", {
    title: "X",
    slug: "x",
    body: "Story",
    tags: "News",
    author: "Author",
    starts: ago(),
    published: "yes",
  });
  const a = await admin();
  const send = () =>
    atomic(() => manage(a, ["admin", "send", "posts", post.id, "1"], {}, new FormData()));
  await send();
  await expect(send()).rejects.toThrow();
  const jobs = await rows<{ payload: string }>(
    sql`select payload from jobs where category='Newsletter'`,
  );
  expect(jobs).toHaveLength(205);
  const to = new Set(jobs.map((j) => (JSON.parse(open(j.payload)) as Letter).to));
  expect(to.size).toBe(205);
  expect(to.has("206@example.org")).toBe(false);
});
it("rolls back earlier batches if a later recipient fails", async () => {
  const { queueBroadcast } = await import("../lib/mail");
  await rows(
    sql`insert into subscribers(email,secret,confirmed) select n||'@example.org','key',true from generate_series(1,102) n`,
  );
  let n = 0;
  await expect(
    atomic(() =>
      queueBroadcast("hello", () => {
        if (++n === 101) throw Error("stop");
        return "url";
      }),
    ),
  ).rejects.toThrow("stop");
  expect(await rows(sql`select id from jobs`)).toHaveLength(0);
});
it("rejects altered migration history and normalizes Windows line endings", async () => {
  const { digestSql } = await import("../lib/migrations");
  const { migrationsCurrent } = await import("../lib/db");
  expect(digestSql("line\r\n")).toBe(digestSql("line\n"));
  expect(digestSql("line\n")).not.toBe(digestSql("changed\n"));
  await migrate();
  expect(await migrationsCurrent()).toBe(true);
  await expect(
    atomic(async () => {
      await rows(sql`update migrations set checksum='invalid' where name='001.sql'`);
      await migrationsCurrent();
      throw Error("unexpected acceptance");
    }),
  ).rejects.toThrow(/history mismatch/);
  expect(await migrationsCurrent()).toBe(true);
});

it("queues a privacy request for the signed-in account and reports unavailable routing", async () => {
  const u = await student(1);
  const request = () =>
    atomic(() =>
      studentAction(
        ["privacy"],
        { kind: "Withdraw consent", scope: "Mentoring", email: "fake@example.org" },
        u,
      ),
    );
  await expect(request()).rejects.toThrow(/unavailable/);
  await add("contact", { email: "team@example.org" });
  expect(await request()).toBe("/privacy?queued=1");
  const job = await one<{ payload: string }>(
    sql`select payload from jobs where category='Privacy request'`,
  );
  const letter = JSON.parse(open(job!.payload)) as Letter;
  expect(letter.to).toBe("team@example.org");
  expect(letter.body).toContain(u.email);
  expect(letter.body).not.toContain("fake@example.org");
});
it("cleans up expired consent records and removes account-linked records on deletion", async () => {
  const { sweep } = await import("../lib/maintenance");
  const u = await student(1);
  await rows(sql`insert into consent_events(student,purpose,notice_version,recorded_at) values
 (null,'idea',repeat('0',64),now()-interval '400 days'),(${u.id},'profile',repeat('0',64),now())`);
  await sweep();
  expect(await rows(sql`select purpose from consent_events`)).toHaveLength(1);
  await rows(sql`delete from students where id=${u.id}`);
  expect(await rows(sql`select purpose from consent_events`)).toHaveLength(0);
});

it("prioritises sign-in codes over bulk mail and stores images transactionally", async () => {
  await mail("student@example.org", "Newsletter", "Later");
  await mail("student@example.org", "Student sign-in", "First");
  const sent: string[] = [];
  await work(async (letter) => { sent.push(letter.body); });
  expect(sent).toEqual(["First"]);
  const { store } = await import("../lib/media");
  vi.stubEnv("MEDIA_STORAGE","postgres");
  try {
    const name = await store(Buffer.from("demo"));
    const url = "https://example.org/images/"+name;
    expect((await serve(new Request(url),name,"")).status).toBe(404);
    const item = await add("people",{name:"Faculty",group:"Professor in charge",post:"Head",photo:name,published:"yes"});
    expect(await (await serve(new Request(url),name,"")).text()).toBe("demo");
    expect(await cleanup(true)).toBe(0);
    await rows(sql`delete from records where id=${item.id}`);
    expect(await cleanup()).toBe(1);
  } finally { vi.unstubAllEnvs(); }
});

it("keeps queued PDFs private, binds each verdict to its bytes and requires manual publication", async () => {
  const { GET, POST } = await import("../app/api/pdf-scan/route");
  const { createHash } = await import("node:crypto");
  const user = await admin();
  const category = (await add("categories", { name: "Guides", published: "yes" })).id;
  const fields = { title: "Guide", type: "Other", category, published: "yes" };
  const doc = await PDFDocument.create();
  doc.addPage();
  const bytes = new Uint8Array(await doc.save());
  const form = new FormData();
  form.set("asset", new File([bytes], "private.pdf", { type: "application/pdf" }));
  const url = "https://example.org/api/pdf-scan";
  const secret = randomBytes(32).toString("hex");
  const authorization = "Bearer " + secret;
  const hash = createHash("sha256").update(bytes).digest("hex");
  vi.stubEnv("CLAMAV_HOST", "");
  vi.stubEnv("KNIT_FUNCTIONS", "1");
  vi.stubEnv("PDF_SCAN_SECRET", secret);
  try {
    expect((await GET(new Request(url))).status).toBe(404);
    expect((await POST(new Request(url))).status).toBe(404);
    const fetchNext = () => GET(new Request(url, { headers: { authorization } }));
    const decide = (name: string, result: string, digest = hash) =>
      POST(new Request(url, { method: "POST", headers: {
        authorization, "x-scan-file": name, "x-scan-result": result, "x-scan-sha256": digest,
      }}));
    const save = (key: string, revision: string, f: FormData) => atomic(() =>
      manage(user, ["admin", "save", "resources", key, revision], fields, f));
    await save("new", "", form);
    const [first] = await list("resources");
    const name = first.d.pendingPdf;
    expect(first.d.published).toBe("");
    expect(first.d.pdf).toBeUndefined();
    expect((await serve(new Request(url), name, "")).status).toBe(404);
    await cleanup();
    const next = await fetchNext();
    expect(next.headers.get("x-scan-file")).toBe(name);
    expect(Buffer.from(await next.arrayBuffer()).equals(bytes)).toBe(true);
    await expect(save(first.id, String(first.revision), new FormData())).rejects.toMatchObject({ status: 409 });
    expect((await decide(name, "clean", "0".repeat(64))).status).toBe(409);
    expect((await decide(name, "error")).status).toBe(400);
    await save(first.id, String(first.revision), form);
    expect((await decide(name, "clean")).status).toBe(409);
    const replaced = (await fetchNext()).headers.get("x-scan-file")!;
    expect((await decide(replaced, "reject")).status).toBe(204);
    expect(await one(sql`select name from media_files where name=${replaced}`)).toBeUndefined();
    const rejected = (await get("resources", first.id))!;
    expect(rejected.d.rejectedPdf).toBe("yes");
    await save(first.id, String(rejected.revision), form);
    const clean = (await fetchNext()).headers.get("x-scan-file")!;
    expect((await decide(clean, "clean")).status).toBe(204);
    expect((await decide(clean, "clean")).status).toBe(409);
    expect((await fetchNext()).status).toBe(204);
    const draft = (await get("resources", first.id))!;
    expect(draft.d.pdf).toBe(clean);
    expect((await serve(new Request(url), clean, "")).status).toBe(404);
    await save(first.id, String(draft.revision), new FormData());
    expect((await serve(new Request(url), clean, "")).status).toBe(200);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("keeps persistence student-only and rotates without extending or sharing sessions", async () => {
  const { activeDevices, revokeDevice, rotateRemembered } = await import("../lib/student-sessions");
  const staff = await admin(), a = await student(401), b = await student(402);
  const options = { remember: true, agent: "Windows NT Chrome/126.0 private-identifier" };
  for (const kind of ["admin", "pending"]) {
    expect(await session("", kind, staff.id, options)).not.toContain("Max-Age");
  }
  const temporary = await session("", "student", a.id);
  expect(temporary).not.toContain("Max-Age");
  const other = sid(temporary);
  const persistent = await session("", "student", a.id, options);
  expect(persistent).toContain("Max-Age=2592000");
  expect(persistent).toContain("HttpOnly");
  const old = sid(persistent);
  const [device, temp] = await activeDevices(a.id, old);
  expect(device.device_label).toBe("Chrome on Windows");
  expect(device.current_device).toBe(true);
  expect(device.expires.getTime() - Date.now()).toBeCloseTo(2592000000, -4);
  expect(temp.expires.getTime() - Date.now()).toBeCloseTo(14400000, -4);
  expect(await rotateRemembered(old)).toBeUndefined();
  await rows(sql`update sessions set rotated_at=now()-interval '5 hours'`);
  expect(await rotateRemembered(other)).toBeUndefined();
  expect((await who(old)).rotate).toBe(true);
  const winners = (await Promise.all([rotateRemembered(old), rotateRemembered(old)])).filter(Boolean);
  expect(winners).toHaveLength(1);
  const fresh = sid(winners[0]!);
  expect(await who(old)).toEqual({});
  expect((await activeDevices(a.id, fresh))[0]).toEqual(device);
  expect(await revokeDevice(b.id, other, device.device_id)).toBe(false);
  expect(await revokeDevice(a.id, fresh, device.device_id)).toBe(false);
  expect(await revokeDevice(a.id, other, device.device_id)).toBe(true);
  expect(await who(fresh)).toEqual({});
  expect((await who(other)).student?.id).toBe(a.id);
  const expired = sid(await session("", "student", b.id, options));
  await rows(sql`update sessions set expires=now(), rotated_at=now()-interval '5 hours' where student=${b.id}`);
  expect(await who(expired)).toEqual({});
  expect(await rotateRemembered(expired)).toBeUndefined();
  expect(await activeDevices(b.id, expired)).toEqual([]);
});

it("validates individual registration choices, required answers and stale forms", async () => {
  const {registrationSpec, formVersion} = await import("../lib/registration");
  const e = await event(), u = await student(1);
  const registrationForm = registrationSpec(JSON.stringify([
    {label:"Tracks", kind:"Checkboxes", options:["A","B"], required:true, captain:false},
    {label:"Phone", kind:"Phone", options:[], required:true, captain:false},
  ]));
  const data = {...e.d,registrationForm};
  await update(e,data);
  const form = new FormData();
  const send = () => atomic(() => register(e.id,u,form));
  await expect(send()).rejects.toThrow(/changed/);
  form.set("registrationVersion", formVersion(data));
  form.set("answer0","Invalid");
  await expect(send()).rejects.toThrow(/Tracks/);
  form.set("answer0","A");
  form.append("answer0","B");
  await expect(send()).rejects.toThrow(/Phone/);
  form.set("answer1","9876543210");
  const ticket = await send();
  expect(JSON.parse(ticket.d.answers)).toEqual({Tracks:"A · B",Phone:"9876543210"});
});

it("keeps slides private to one team entry, moves them on confirmation and notifies the captain", async () => {
  const {registrationSpec,formVersion} = await import("../lib/registration");
  const e = await event(), a = await student(1), b = await student(2);
  const registrationForm = registrationSpec(JSON.stringify([
    {label:"Slides", kind:"PowerPoint", options:[], required:true, captain:true},
  ]));
  const data = {...e.d,registrationForm,teamSize:"2",capacity:"2"};
  await update(e,data);
  const form = new FormData();
  form.set("registrationVersion",formVersion(data));
  const create = () => atomic(() => studentAction(["squad",e.id,"create"],{team:"Red"},a,form));
  form.set("answer0",new File(["not a deck"],"slides.pptx"));
  await expect(create()).rejects.toThrow(/presentation/);
  const {zipSync} = await import("fflate");
  const xml = new TextEncoder().encode("<xml/>");
  const slides = zipSync({"[Content_Types].xml":xml,"ppt/presentation.xml":xml,"ppt/slides/slide1.xml":xml});
  form.set("answer0",new File([new Uint8Array(slides)],"demo.pptx"));
  await create();
  const leader = (await list("rosters"))[0];
  form.delete("answer0");
  await atomic(() => studentAction(["squad",e.id,"join"],{code:leader.d.code},b,form));
  const seats = await list("attendance");
  const deck = await one<{record_id:string}>(sql`select record_id from registration_decks`);
  expect(deck?.record_id).toBe(seats.find(s => s.owner===a.id)?.id);
  expect(seats.find(s => s.owner===b.id)?.d.answers).toBeUndefined();
  const job = await one<{payload:string}>(sql`select payload from jobs where category='New teammate'`);
  expect(JSON.parse(open(job!.payload)).to).toBe(a.email);
});

it("manages pending and complete teams, exports submitted answers and removes a whole team atomically", async () => {
  const e = await event(), a = await admin(), u = await student(1), b = await student(2);
  const data = {...e.d, teamSize:"2", capacity:"4"};
  await update(e,data);
  await atomic(() => studentAction(["squad",e.id,"create"], {team:"Red"}, u));
  const first = (await list("rosters"))[0];
  const exportSheet = () => manage(a, ["admin","event-export","attendance",e.id], {}, new FormData());
  const pending = await exportSheet() as Response;
  expect(await pending.text()).toContain("Pending team");
  await expect(manage({...a,role:"gate",grants:{}}, ["admin","event-export","attendance",e.id], {}, new FormData())).rejects.toThrow();
  await atomic(() => studentAction(["squad",e.id,"join"],{code:first.d.code},b));
  const seats = await list("attendance");
  const confirmation = await rows<{payload:string}>(sql`select payload from jobs where category='Registration confirmed' order by id`);
  expect(confirmation).toHaveLength(2);
  for (const job of confirmation) {
    const letter = JSON.parse(open(job.payload));
    expect(letter.body).toContain("Team: Red");
    expect(letter.body).toContain("Venue: Hall");
    const seat = seats.find((s) => s.d.email === letter.to)!;
    expect(letter.ticket).toBe(ticket(seat));
    expect(letter.pass).toEqual({
      title: e.d.title, starts: e.d.starts, venue: e.d.venue, name: seat.d.name, roll: seat.d.roll,
    });
  }
  const sheet = await (await exportSheet() as Response).text();
  expect(sheet).toContain("Captain");
  expect(sheet).toContain("Member");
  const op = ["admin","remove-registration","attendance",seats[0].id,String(seats[0].revision)];
  await expect(atomic(() => manage(a,op,{},new FormData()))).rejects.toThrow(/DELETE/);
  await expect(atomic(() => manage({...a,role:"gate",grants:{}},op,{confirmDelete:"DELETE"},new FormData()))).rejects.toThrow();
  await atomic(() => manage(a,op,{confirmDelete:"DELETE"},new FormData()));
  expect(await list("attendance")).toHaveLength(0);
  expect(await rows(sql`select id from students`)).toHaveLength(2);
  // Tickets queued before removal must not be delivered afterwards.
  const {validRegistrationMail} = await import("../lib/mail-attachments");
  expect(await validRegistrationMail(JSON.parse(open(confirmation[0].payload)))).toBe(false);
});

it("director can delete a test event with registrations without deleting students or submitted ideas", async () => {
  const e = await event(), a = await admin(), u = await student(1);
  await register(e.id,u);
  await submitIdea({title:"Idea",concept:"Keep me"},u);
  const idea = (await list("ideas"))[0];
  await update(idea,{...idea.d,status:"Scheduled"},e.id);
  const op = ["admin","delete-event-data","events",e.id,String(e.revision)];
  await expect(atomic(() => manage(a,op,{confirmDelete:"DELETE"},new FormData()))).rejects.toThrow();
  await expect(atomic(() => manage({...a,role:"editor",grants:{}},op,{confirmDelete:"DELETE "+e.d.slug},new FormData()))).rejects.toThrow();
  await atomic(() => manage(a,op,{confirmDelete:"DELETE "+e.d.slug},new FormData()));
  expect(await get("events",e.id)).toBeUndefined();
  expect(await list("attendance")).toHaveLength(0);
  expect(await rows(sql`select id from students`)).toHaveLength(1);
  expect((await get("ideas",idea.id))?.parent).toBeNull();
  expect((await get("ideas",idea.id))?.d.status).toBe("Shortlisted");
});

it("keeps Canva template private, validates layout, preserves it on edit and queues one PDF per attendee", async () => {
  const {defaultLayout} = await import("../lib/certificate-layout");
  const {issuedCertificate,renderCertificate} = await import("../lib/certificate");
  const {mailAttachments,validRegistrationMail} = await import("../lib/mail-attachments");
  const e = await event(), a = await admin(), u = await student(1);
  const file = new FormData();
  const png = await sharp({create:{width:1200,height:840,channels:3,background:"#f7f5ef"}}).png().toBuffer();
  file.set("certificateImage", new File([new Uint8Array(png)],"canva.png"));
  const layout = Object.fromEntries(Object.entries(defaultLayout).map(([k,v])=>[k,String(v)]));
  const op = ["admin","certificate-template","events",e.id,String(e.revision)];
  await expect(atomic(() => manage({...a,role:"editor",grants:{}},op,layout,file))).rejects.toThrow();
  await expect(atomic(() => manage(a,op,{...layout,qrY:"99"},file))).rejects.toThrow();
  await atomic(() => manage(a,op,layout,file));
  const saved = (await get("events",e.id))!;
  expect(saved.d.certificateTemplate).toBeTruthy();
  expect((await serve(new Request("http://localhost"),saved.d.certificateTemplate,"")).status).toBe(404);
  await cleanup();
  expect(await (await import("../lib/media")).loadPrivateMedia(saved.d.certificateTemplate)).toBeTruthy();
  await atomic(() => manage(a,["admin","save","events",e.id,String(saved.revision)],
    {...saved.d,description:"Updated details"},new FormData()));
  const updated = (await get("events",e.id))!;
  expect(updated.d.certificateTemplate).toBe(saved.d.certificateTemplate);
  const studentRecord = await register(e.id,u);
  const attended = await update(studentRecord,{...studentRecord.d,status:"Attended",checked:local()});
  const second = await student(2);
  await update(updated,{...updated.d,starts:ago(),ends:ago()});
  await add("attendance",{...studentRecord.d,name:"No Show",email:second.email,roll:second.roll,ticket:token()},second.id,e.id);
  await atomic(() => manage(a,["admin","release","attendance",attended.id,String(attended.revision)],{},new FormData()));
  const issued = (await get("attendance",attended.id))!;
  const current = (await get("events",e.id))!;
  const proof = await issuedCertificate(issued.id,issued.d.certificate,u.email);
  expect(proof).toBeDefined();
  const doc = await PDFDocument.load(await renderCertificate(issued.d,current.d));
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getPage(0).getWidth()).toBe(840);
  const jobs = await rows<{payload:string}>(sql`select payload from jobs where category='Participation certificate'`);
  expect(jobs).toHaveLength(1);
  const letter = JSON.parse(open(jobs[0].payload));
  expect(letter.to).toBe(u.email);
  expect(await validRegistrationMail(letter)).toBe(true);
  expect((await mailAttachments(letter))?.[0].content.subarray(0,5).toString()).toBe("%PDF-");
  await expect(atomic(() => manage(a,["admin","certificate-template","events",e.id,String(current.revision)],layout,file))).rejects.toThrow(/locked/);
});

it("keeps certificate backgrounds in database media without exposing signatures publicly", async () => {
  const {saveCertificateImage} = await import("../lib/certificate");
  const {loadPrivateMedia} = await import("../lib/media");
  vi.stubEnv("MEDIA_STORAGE","postgres");
  try {
    const image = await sharp({create:{width:1000,height:700,channels:3,background:"#fafafa"}}).png().toBuffer();
    const name = await saveCertificateImage(new File([new Uint8Array(image)],"certificate.png"));
    const e = await event();
    await update(e,{...e.d,certificateTemplate:name});
    expect((await serve(new Request("http://localhost"),name,"")).status).toBe(404);
    await cleanup();
    expect(await loadPrivateMedia(name)).toBeTruthy();
    await rows(sql`delete from records where id=${e.id}`);
    await cleanup();
    expect(await loadPrivateMedia(name)).toBeUndefined();
  } finally { vi.unstubAllEnvs(); }
});
