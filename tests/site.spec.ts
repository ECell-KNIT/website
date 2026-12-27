import axe from "axe-core";
import { test, expect, type Page } from "@playwright/test";
import { ticket } from "../lib/manage";
import { randomBytes } from "node:crypto";
import { digest, seal, open, totp, local, token } from "../lib/core";
import { pool, sql, rows, one, add, get, update } from "../lib/db";
import { demo } from "../lib/maintenance";
const secret = randomBytes(20),
  password = token();
test.beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
    throw Error("Requires _test database");
  await pool.query(
    "truncate records,students,admins,jobs,buckets,receipts,challenges,subscribers,media_files restart identity cascade",
  );
  await demo(true);
  await rows(
    sql`insert into admins(username,password,device,role) values('operator',${await digest(password)},${seal(secret.toString("hex"))},'director')`,
  );
  const published = "yes";
  await add("posts", {
    title: "Safe story",
    slug: "safe-story",
    published,
    author: "Author",
    tags: "Test",
    starts: local(Date.now() - 3600000),
    body: "**Founder** <script>alert(1)</script>",
  });
  await add("startups", {
    name: "Venture",
    tagline: "Tagline",
    slug: "venture",
    founders: "Founder",
    people: "",
    sector: "Education",
    stage: "Prototype",
    founded: "2025",
    description: "About",
    published,
  });
  await add("sponsors", { name: "Partner", level: "Supporter", published });
  await add("mentors", { name: "Speaker", expertise: "Design", bio: "Test bio", published });
  const c = await add("categories", { name: "Funding", published });
  await add(
    "resources",
    {
      title: "Past grant",
      type: "Funding scheme",
      deadline: local(Date.now() - 3600000),
      link: "https://example.org",
      published,
    },
    null,
    c.id,
  );
});
test.afterAll(async () => {
  await pool.end();
});
async function submit(p: Page) {
  const button = p.locator('form button[type="submit"]').first();
  const consent = button.locator("xpath=ancestor::form").locator('[name="_consent"]');
  if (await consent.count()) await consent.check();
  await button.click();
}
test("keyboard users can skip navigation and close the mobile menu", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  const menu = page.locator(".menu");
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(page.locator("#nav a").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("public pages pass automated WCAG A and AA checks", async ({ page }) => {
  test.setTimeout(180000);
  for (const path of [
    "/",
    "/events",
    "/events/demo-workshop",
    "/e-talks",
    "/ideas",
    "/signin",
    "/team",
    "/alumni",
    "/mentors",
    "/resources",
    "/startups",
    "/startups/venture",
    "/sponsors",
    "/ideas/track",
    "/blog/safe-story",
    "/blog",
    "/privacy",
    "/recruitment",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    expect(new URL(page.url()).pathname).toBe(path);
    await page.evaluate(axe.source);
    const issues = await page.evaluate(async () => {
      await document.fonts.ready;
      const result = await (window as typeof window & { axe: typeof axe }).axe.run({
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      });
      return result.violations.map((v) => ({
        rule: v.id,
        nodes: v.nodes.map((n) => n.target.join(" ")),
      }));
    });
    expect.soft(issues, path).toEqual([]);
  }
});
test("public mobile pages, dark artwork, metadata, responsive navigation and no script leaks", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(page.url() + " " + e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 200));
  });
  for (const url of [
    "/",
    "/events",
    "/events/demo-workshop",
    "/e-talks",
    "/team",
    "/alumni",
    "/ideas",
    "/ideas/track",
    "/recruitment",
    "/privacy",
    "/startups",
    "/startups/venture",
    "/mentors",
    "/sponsors",
    "/blog",
    "/blog/safe-story",
    "/resources",
  ]) {
    const r = await page.goto(url);
    expect(r?.status()).toBe(200);
    expect(r?.headers()["content-security-policy"]).toContain("nonce-");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    if (url === "/") {
      await expect(page.locator(".hero .scroll, .motion")).toHaveCount(0);
      await page.locator(".questions summary").click();
      await expect(page.locator(".questions p")).toBeVisible();
      await page.locator(".menu").click();
      await expect(page.locator("#nav")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator("#nav")).toBeHidden();
      await expect(page.locator(".next-event")).toContainText("First pitch");
      expect(await page.evaluate(() => document.fonts.check("16px Space"))).toBe(true);
    }
    if (url === "/blog") {
      await expect(page.locator('a[href="/rss.xml"], link[type="application/rss+xml"]')).toHaveCount(0);
      await expect(page.locator('main a[href="/blog/safe-story"]')).toBeVisible();
      await expect(page.getByRole("button", { name: "Subscribe", exact: true })).toBeVisible();
    }
    if (url === "/resources") await expect(page.locator("main")).toContainText("Closed");
    if (url === "/blog/safe-story") await expect(page.locator(".story strong")).toHaveText("Founder");
    if (url === "/events/demo-workshop")
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /First pitch/);
  }
  expect(errors).toEqual([]);
});
test("no JavaScript navigation, anonymous submission and tracking", async ({ browser }) => {
  const p = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 360, height: 720 } });
  await p.goto("/");
  await p.locator("header").getByText("Idea Notebook", { exact: true }).click();
  await p.fill('[name="title"]', "Pitch");
  await p.fill("textarea", "x\n" + "a".repeat(2498));
  await submit(p);
  await expect(p.locator("h2")).toContainText("Idea received");
  const code = (await p.locator("h2").innerText()).split(" ").at(-1)!;
  await p.locator(".btn").click();
  await p.fill('[name="code"]', code);
  await submit(p);
  await expect(p.locator("h2")).toHaveText("Received");
  await p.close();
});
test("rejects cross-origin, traps bots and refuses duplicate submissions", async ({ page }) => {
  await page.goto("/ideas");
  const data = await page
    .locator("form")
    .evaluate(
      (form) => Object.fromEntries(new FormData(form as HTMLFormElement)) as Record<string, string>,
    );
  const post = (origin: string, website: string) =>
    page.request.post("/submit", {
      headers: { origin },
      form: { ...data, title: "Idea", concept: "Text", website },
    });
  expect((await post("https://wrong.example", "")).status()).toBe(403);
  expect((await post(process.env.ORIGIN!, "bot")).status()).toBe(403);
  const box = page.locator('[name="_consent"]');
  await expect(box).not.toBeChecked();
  expect((await post(process.env.ORIGIN!, "")).status()).toBe(400);
  data._consent = "stale";
  expect((await post(process.env.ORIGIN!, "")).status()).toBe(409);
  data._consent = await box.inputValue();
  expect((await post(process.env.ORIGIN!, "")).status()).toBe(200);
  expect((await post(process.env.ORIGIN!, "")).status()).toBe(409);
});
test("student code, application edits, registration, PDF, public verification and isolation", async ({
  page,
}) => {
  await page.goto("/signin");
  const email = "profile@example.org";
  await page.fill("[name=email]", email);
  await submit(page);
  await expect(page).toHaveURL(/signin\/code/);
  const job = await one<{ payload: string }>(
    sql`select payload from jobs where category='Student sign-in' order by id desc limit 1`,
  );
  const code = JSON.parse(open(job!.payload)).body.split(" is ")[1].split(".")[0];
  await page.fill("[name=email]", email);
  await page.fill("[name=code]", code);
  await submit(page);
  await expect(page).toHaveURL(/dashboard\/profile/);
  await page.fill("[name=name]", "Student One");
  await page.fill("[name=roll]", "25204");
  await page.selectOption("[name=branch]", "CSE");
  await page.selectOption("[name=year]", "2");
  await submit(page);
  await expect(page.locator("main")).toContainText("25204");
  const pitchLink = page.locator('.dashboard a[href="/dashboard/pitch"]');
  await expect(pitchLink).toHaveCSS("color", "rgb(11, 12, 8)");
  await expect(pitchLink).toHaveCSS("text-decoration-line", "none");
  await pitchLink.click();
  await expect(page.locator('.check-row input[name="referral"]')).toBeVisible();
  for (const name of ["title", "problem", "solution", "audience", "team", "support"])
    await page.fill("[name=" + name + "]", "Orbit " + name);
  await page.selectOption("[name=stage]", "Prototype");
  await submit(page);
  await expect(page.locator("main")).toContainText("Orbit title");
  await page.goto("/startups");
  await expect(page.locator("main")).not.toContainText("Orbit title");
  await page.goto("/recruitment");
  await page.selectOption("[name=role]", "Events");
  await submit(page);
  await page.getByText("Edit application").click();
  await page.selectOption("[name=role]", "Design");
  await submit(page);
  await expect(page.locator("main")).toContainText("Design");
  await page.goto("/events/demo-workshop");
  await submit(page);
  await expect(page.locator(".ticket")).toHaveCount(0);
  const demoEvent = (await one(
    sql`select * from records where kind='events' and d->>'slug'='demo-workshop'`,
  ))!;
  await update(demoEvent, { ...demoEvent.d, starts: local(Date.now() + 3600000) });
  await page.reload();
  await expect(page.locator(".ticket")).toBeVisible();
  const i = (await one(sql`select * from records where kind='attendance'`))!;
  await page.addScriptTag({ url: "/qr.js" });
  const scanned = await page.locator(".ticket").evaluate(async (el) => {
    const img = el as HTMLImageElement;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const read = (
      window as unknown as { jsQR: (data: Uint8ClampedArray, w: number, h: number) => { data: string } }
    ).jsQR;
    return read(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
      .data;
  });
  expect(scanned).toBe(ticket(i));
  const e = (await get("events", i.parent!))!;
  await update(e, { ...e.d, starts: local(Date.now() - 7200000), ends: local(Date.now() - 60000) });
  const certificate = randomBytes(16).toString("hex");
  await update(i, { ...i.d, status: "Attended", checked: local(), certificate });
  const file = await page.request.get("/download/" + i.id);
  expect(file.status()).toBe(200);
  expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.goto("/verify/" + certificate);
  await expect(page.locator("main")).toContainText("Student One");
  await page.goto("/admin/analytics");
  await expect(page.getByRole("heading", { name: "Student account active" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Unique attendees");
  await page.getByRole("button", { name: "Sign out and continue" }).click();
  await expect(page).toHaveURL(/[/]admin$/);
  await expect(page.locator("[name=username]")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Overview");
  await page.context().clearCookies();
  expect((await page.request.get("/download/" + i.id)).status()).toBe(404);
});
test("configured admin can choose email OTP without changing the authenticator flow", async ({
  page,
}) => {
  await rows(sql`update admins set email_otp='alternate@example.org' where username='operator'`);
  try {
    await page.goto("/admin/verify/email");
    await expect(page).toHaveURL(/\/admin$/);
    await page.fill("[name=username]", "operator");
    await page.fill("[name=password]", password);
    await submit(page);
    await expect(page).toHaveURL(/admin\/verify$/);
    await page.getByRole("link", { name: "Use email OTP instead" }).click();
    await expect(page).toHaveURL(/admin\/verify\/email$/);
    await expect(page.getByText("a…@example.org", { exact: false })).toBeVisible();
    await expect(page.getByText("alternate@example.org", { exact: false })).toHaveCount(0);
    await page.getByRole("button", { name: "Send email code" }).click();
    await expect(page.getByRole("status")).toContainText("Code requested");
    const job = await one<{ payload: string }>(
      sql`select payload from jobs where category='Council sign-in' order by id desc limit 1`,
    );
    const code = JSON.parse(open(job!.payload)).body.match(/code is (\d{6})/)[1];
    await page.getByRole("textbox", { name: "Email OTP" }).fill(code);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Overview." })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
  } finally {
    await rows(sql`update admins set email_otp=null where username='operator'`);
    await rows(sql`delete from sessions where staff=(select id from admins where username='operator')`);
  }
});

test("pending session excluded, council editors and CSV", async ({ page }) => {
  await page.goto("/admin");
  await page.fill("[name=username]", "operator");
  await page.fill("[name=password]", password);
  await submit(page);
  await expect(page).toHaveURL(/admin\/verify/);
  await expect(page.locator("[name=code]")).toHaveAccessibleDescription(
    "Enter six digits from your authenticator.",
  );
  const r = await page.request.get("/admin/people", { maxRedirects: 0 });
  expect([307, 308]).toContain(r.status());
  await page.fill("[name=code]", totp(secret, Math.floor(Date.now() / 30000)));
  await submit(page);
  await expect(page.locator("h1")).toContainText("Overview");
  await page.goto("/admin/analytics");
  await expect(page.locator("main")).toContainText("Unique attendees");
  await page.getByRole("link", { name: "30 days", exact: true }).click();
  await expect(page).toHaveURL(/period=30/);
  await expect(page.locator("main")).toContainText("Startup submissions");
  for (const k of [
    "people",
    "events",
    "rounds",
    "analytics",
    "applications",
    "pitches",
    "ideas",
    "attendance",
    "reports",
    "requests",
    "categories",
    "resources",
    "mentors",
    "jobs",
    "contact",
    "homepage",
    "privacy",
    "academic",
    "impact",
    "sponsors",
    "startups",
    "posts",
    "faqs",
    "announcements",
  ]) {
    await page.goto("/admin/" + k);
    await expect(page.locator("h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
  await page.goto("/admin/resources/new");
  const categoryName = page.locator('[name="categoryName"]');
  await expect(categoryName).toBeHidden();
  await page.selectOption('[name="category"]', "new");
  await expect(categoryName).toBeVisible();
  await categoryName.fill("Student toolkit");
  await page.fill('[name="title"]', "Sample toolkit");
  await page.selectOption('[name="type"]', "Other");
  await page.fill('[name="link"]', "https://example.org/toolkit");
  await page.locator(".editor button[type=submit]").click();
  await expect(page.locator("main")).toContainText("Sample toolkit");
  const saved = await one<{published: string}>(sql`select c.d->>'published' as published from records r
    join records c on c.id=r.parent where r.kind='resources' and r.d->>'title'='Sample toolkit'
    and c.kind='categories' and c.d->>'name'='Student toolkit'`);
  expect(saved?.published).toBe("");
  await page.goto("/admin/people/new");
  await page.selectOption("[name=group]", "Professor in charge");
  await expect(page.locator("[name=graduation]")).toBeHidden();
  await page.selectOption("[name=group]", "Alumni");
  await expect(page.locator("[name=graduation]")).toBeVisible();
  await page.selectOption("[name=group]", "Team");
  await page.fill("[name=name]", "Member");
  await page.fill("[name=post]", "Lead");
  await page.selectOption("[name=branch]", "CSE");
  await page.selectOption("[name=year]", "2");
  await page.setInputFiles("[name=asset]", "public/knit.webp");
  await expect(page.getByAltText("Photo preview")).toBeVisible();
  await page.locator(".editor button[type=submit]").click();
  await expect(page.locator("main")).toContainText("Member");
  await page.goto("/admin/rounds/new");
  await page.getByText("Add question", { exact: true }).click();
  await expect(page.locator("[name=prompt]")).toBeVisible();
  await page.fill("[name=title]", "Second round");
  await page.fill("[name=notice]", "Invitation");
  await page.fill("[name=starts]", local(Date.now() + 86400000 * 5));
  await page.fill("[name=ends]", local(Date.now() + 86400000 * 6));
  await page.fill("[name=roleName]", "Events");
  await page.fill("[name=prompt]", "Tell us why");
  await page.selectOption("[name=answerType]", "Single choice");
  await page.fill("[name=choices]", "Yes, No");
  await page.getByText("Save draft", { exact: true }).click();
  await expect(page.locator("main")).toContainText("Second round");
  await page.getByText("Second round", { exact: false }).first().click();
  await expect(page.getByRole("textbox", { name: "Choices, separated by commas" })).toHaveValue(
    "Yes, No",
  );
  await page.goto("/admin/applications");
  if (await page.locator("[name=selected]").count()) {
    const download = page.waitForEvent("download");
    await page.getByText("Export CSV").click();
    expect((await download).suggestedFilename()).toBe("council.csv");
  }
});
test("health, metadata, unauthorised and missing routes", async ({ request }) => {
  for (const path of ["/healthz", "/robots.txt", "/sitemap.xml", "/favicon.ico", "/site.css"]) {
    const r = await request.get(path);
    expect(r.status()).toBe(200);
    expect(r.headers()["referrer-policy"]).toBe("strict-origin");
    if (path === "/healthz") expect(await r.text()).toBe("ok");
    if (path === "/sitemap.xml") {
      expect(await r.text()).toContain("demo-workshop");
      expect(await r.text()).not.toContain("/admin");
    }
  }
  expect((await request.get("/rss.xml")).status()).toBe(404);
  expect((await request.get("/missing")).status()).toBe(404);
  expect((await request.get("/connect", { maxRedirects: 0 })).status()).toBe(307);
  expect((await request.delete("/ideas")).status()).toBe(405);
});
test("More dismisses outside and mentors link to sign-in", async ({ page }) => {
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/mentors");
    await page.locator(".menu-ready").waitFor();
    if (width === 360) await page.locator("button.menu").click();
    const summary = page.locator("#nav .more summary");
    const more = page.locator("#nav .more");
    await summary.click();
    await expect(more).toHaveAttribute("open", "");
    await page.locator("header .bar").click({ position: { x: 2, y: 2 } });
    await expect(more).not.toHaveAttribute("open", "");
    await summary.click();
    await page.keyboard.press("Tab");
    await expect(more.locator("a").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(summary).toBeFocused();
    await expect(more).not.toHaveAttribute("open", "");
    await summary.click();
    const link = page.getByRole("main").getByRole("link", { name: "Sign in", exact: true });
    await link.focus();
    await expect(more).not.toHaveAttribute("open", "");
    if (width === 360) await page.locator("button.menu").click();
    await link.click();
    await expect(page).toHaveURL(/\/signin$/);
  }
});
test("desktop visual shell and unique public navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  for (const url of [
    "/",
    "/ideas",
    "/events",
    "/recruitment",
    "/team",
    "/blog",
    "/resources",
    "/mentors",
    "/sponsors",
    "/startups",
  ]) {
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    const links = await page
      .locator("header a[href], main a[href]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    const duplicates = links.filter((s, i) => links.indexOf(s) !== i);
    const expected = url === "/" ? ["/events", "/mentors", "/resources", "/startups"] : [];
    if (
      url === "/mentors" ||
      (url === "/recruitment" && (await page.locator('main a[href="/signin"]').count()))
    )
      expected.push("/signin");
    expect(duplicates).toEqual(expected);
    if (url === "/") {
      await expect(page.locator(".launch-card")).toHaveCount(4);
      await expect(page.locator('#founders a[href="/connect"]')).toBeVisible();
    }
    const footer = page.locator("footer");
    const footerLinks = await footer
      .locator("a[href]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    expect(footerLinks).toContain("/mentors");
    expect(footerLinks).toContain("/privacy");
    expect(new Set(footerLinks).size).toBe(footerLinks.length);
    if (url === "/") {
      await expect(page.locator(".hero .scroll, .motion")).toHaveCount(0);
      await expect(page.locator("canvas")).toBeVisible();
    }
    if (process.env.REVIEW_DIR && (url === "/" || url === "/ideas"))
      await page.screenshot({
        path: process.env.REVIEW_DIR + (url === "/" ? "home" : "ideas") + ".png",
      });
  }
});
test("production cache headers separate assets, pages and protected media", async ({ request }) => {
  const page = await request.get("/ideas");
  expect(page.headers()["cache-control"]).toContain("no-store");
  const chunk = (await page.text()).match(/\/_next\/static\/[^"]+?\.js/)![0];
  const cache = async (path: string) => (await request.get(path)).headers()["cache-control"];
  expect.soft(await cache(chunk)).toMatch(/public.*immutable/);
  expect.soft(await cache("/site.css?v=2")).toMatch(/public.*max-age=0/);
  expect(await cache("/download/missing")).toContain("no-store");
  const { store } = await import("../lib/media");
  const photo = await store(Buffer.from("image"));
  const item = await add("people", {
    name: "Faculty",
    post: "Head",
    group: "Professor in charge",
    photo,
    published: "yes",
  });
  const url = "/images/" + photo;
  expect.soft(await cache(url)).toContain("public");
  await update(item, { ...item.d, published: "" });
  const denied = await request.get(url, { headers: { "If-None-Match": "*" } });
  expect(denied.status()).toBe(404);
  expect(denied.headers()["cache-control"]).toContain("no-store");
  const { session } = await import("../lib/auth");
  const a = await one(sql`select id from admins where username='operator'`);
  const cookie = (await session("", "admin", a!.id)).split(";")[0];
  const preview = await request.get(url, { headers: { cookie } });
  expect(preview.status()).toBe(200);
  expect(preview.headers()["cache-control"]).toContain("no-store");
});
test("one campus network can exceed the old sign-in caps", async ({ request }) => {
  const { formToken, sign } = await import("../lib/core");
  const { noticeVersion } = await import("../lib/consent");
  const { defaults } = await import("../lib/catalog");
  const seed = token();
  for (const [op, count] of [
    ["magic", 12],
    ["redeem", 30],
  ] as const) {
    const key = sign("attempt:" + op + ":" + sign("ip:127.0.0.1"));
    await rows(sql`insert into buckets values(${key},${count},now()+interval '10 minutes')
      on conflict(key) do update set n=excluded.n`);
    const response = await request.post("/submit", {
      headers: { origin: process.env.ORIGIN!, cookie: "seed=" + seed },
      form: {
        _consent: noticeVersion(op, defaults.privacy.notice),
        _csrf: formToken(seed, op),
        _op: op,
        email: "campus@example.org",
        code: "invalid",
      },
      maxRedirects: 0,
    });
    expect.soft(response.status()).toBe(op === "magic" ? 303 : 403);
  }
});
test("no-script validation returns to the right form with text intact and fresh credentials", async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/ideas");
  const concept = "Keep this <b>text</b> & a newline\n" + "x".repeat(2200);
  await page.fill("[name=title]", "   ");
  await page.fill("[name=concept]", concept);
  await page.fill("[name=email]", "draft@example.org");
  await submit(page);
  const link = page.locator("a.btn");
  await expect(link).toHaveAttribute("href", /^\/ideas\?/);
  expect(await link.getAttribute("href")).not.toContain("draft@example.org");
  await link.click();
  await expect(page.locator("[name=concept]")).toHaveValue(concept);
  await expect(page.locator("[name=email]")).toHaveValue("draft@example.org");
  await page.fill("[name=title]", "Fixed");
  await submit(page);
  await expect(page.locator("h2")).toContainText("Idea received");
  for (const [path, field, value, secret] of [
    ["/signin/code", "email", "draft@example.org", "code"],
    ["/admin", "username", "invalid-user", "password"],
  ]) {
    await page.goto(path);
    await page.fill("[name=" + field + "]", value);
    await page.fill("[name=" + secret + "]", "private-credential");
    await submit(page);
    expect(await page.content()).not.toContain("private-credential");
    await page.locator("a.btn").click();
    await expect(page.locator("[name=" + field + "]")).toHaveValue(value);
    await expect(page.locator("[name=" + secret + "]")).toHaveValue("");
  }
  await page.close();
});
test("bulb limits per-frame paths and stays still with reduced motion", async ({ page }) => {
  await page.addInitScript(() => {
    const p = CanvasRenderingContext2D.prototype;
    const arc = p.arc,
      clear = p.clearRect;
    p.arc = function (...args) {
      if (this.canvas.isConnected)
        this.canvas.dataset.dots = String(Number(this.canvas.dataset.dots || 0) + 1);
      arc.apply(this, args);
    };
    p.clearRect = function (...args) {
      if (this.canvas.isConnected) {
        this.canvas.dataset.frames = String(Number(this.canvas.dataset.frames || 0) + 1);
        this.canvas.dataset.dots = "0";
      }
      clear.apply(this, args);
    };
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const canvas = page.locator("canvas");
  await expect.poll(async () => Number(await canvas.getAttribute("data-frames"))).toBeGreaterThan(3);
  expect(Number(await canvas.getAttribute("data-dots"))).toBeLessThan(3000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(canvas).toHaveAttribute("data-frames", /\d+/);
  const frames = await canvas.getAttribute("data-frames");
  await page.waitForTimeout(150);
  expect(await canvas.getAttribute("data-frames")).toBe(frames);
  expect(Number(await canvas.getAttribute("data-dots"))).toBeLessThan(3000);
});
test("verified KNIT profile has only an editable display name without JavaScript", async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  const email = "first.middle.258101@knit.ac.in";
  await page.goto("/signin");
  await page.fill("[name=email]", email);
  await submit(page);
  await expect(page).toHaveURL(/signin\/code/);
  const job = await one<{ payload: string }>(
    sql`select payload from jobs where category='Student sign-in' order by id desc limit 1`,
  );
  await page.fill("[name=email]", email);
  await page.fill("[name=code]", JSON.parse(open(job!.payload)).body.split(" is ")[1].split(".")[0]);
  await submit(page);
  await expect(page.locator("main")).toContainText("258101 · B.Tech (Lateral Entry) · Civil");
  await expect(page.locator("[name=roll],[name=branch],[name=year],[name=program]")).toHaveCount(0);
  await page.fill("[name=name]", "Student Two");
  await submit(page);
  await expect(page.locator("main")).toContainText("Student Two");
  await page.close();
});
test("anonymous cache never shares seeds, nonces or previews after unpublishing", async ({
  browser,
}) => {
  const first = await browser.newPage(),
    second = await browser.newPage();
  const shown = await add("people", {
    group: "Professor in charge",
    name: "Temporary Faculty",
    post: "Chair",
    published: "yes",
  });
  const response = await first.goto("/team");
  await expect(first.getByText("Temporary Faculty")).toBeVisible();
  const other = await second.goto("/team");
  expect(other!.headers()["content-security-policy"]).not.toBe(
    response!.headers()["content-security-policy"],
  );
  const seed = async (p: Page) => (await p.context().cookies()).find((c) => c.name === "seed")!.value;
  expect(await seed(first)).not.toBe(await seed(second));
  await update(shown, { ...shown.d, published: "" });
  await first.reload();
  await expect(first.getByText("Temporary Faculty")).toHaveCount(0);
  await first.close();
  await second.close();
});
test("minified scanner reads a signed ticket from a simulated camera and checks in", async ({
  page,
}) => {
  const { session } = await import("../lib/auth");
  const { register } = await import("../lib/student");
  const { passDetails, renderEntryPass } = await import("../lib/entry-pass");
  const { atomic } = await import("../lib/db");
  const staff = (await one(sql`select id from admins where username='operator'`))!;
  const sid = (await session("", "admin", staff.id)).split(";")[0].slice(4);
  await page.context().addCookies([{ name: "sid", value: sid, url: process.env.ORIGIN! }]);
  const student = (await one<import("../lib/db").Student>(
    sql`insert into students(email,name,roll,branch,year) values('camera@example.org','Test','25321','Electrical',2) returning *`,
  ))!;
  const event = await add("events", {
    title: "Scan",
    slug: "scan",
    venue: "Hall",
    description: "Workshop",
    starts: local(Date.now() + 1800000),
    ends: local(Date.now() + 3600000),
    published: "yes",
    capacity: "10",
    mode: "Internal",
  });
  const reg = await atomic(() => register(event.id, student));
  const proof = ticket(reg);
  const pass = await renderEntryPass(proof, passDetails(event.d, reg.d));
  const frame = "data:image/png;base64," + pass.toString("base64");
  await page.addInitScript((url) => {
    // Feed the real scanner a stream of QR frames instead of requiring physical hardware.
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 480;
        const stream = canvas.captureStream(10);
        const timer = setInterval(() => {
          if (!stream.active) clearInterval(timer);
          else {
            const w = Math.round((480 * image.width) / image.height);
            canvas.getContext("2d")!.drawImage(image, Math.floor((480 - w) / 2), 0, w, 480);
          }
        }, 100);
        return stream;
      },
    });
  }, frame);
  const response = await page.goto("/admin/attendance/scan?parent=" + event.id);
  expect(response?.headers()["permissions-policy"]).toContain("camera=(self)");
  await page.waitForFunction(() => !!document.getElementById("scan")?.onclick);
  await page.locator("#scan").click();
  await expect(page.locator("[name=lookup]")).toHaveValue(proof);
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect.poll(async () => (await get("attendance", reg.id))?.d.status).toBe("Attended");
});

test("two verified accounts form a team and each gets a ticket", async ({ browser }) => {
  const { session } = await import("../lib/auth");
  const event = await add("events", {
    title: "Design Sprint",
    slug: "design-sprint",
    description: "A challenge",
    venue: "Campus",
    starts: local(Date.now() + 3600000),
    ends: local(Date.now() + 7200000),
    mode: "Internal",
    capacity: "2",
    teamSize: "2",
    published: "yes",
  });
  const member = async (n: number) => {
    const u = await one(
      sql`insert into students(email,name,roll,branch,year) values(${"squad" + n + "@example.org"},${"Student " + n},${"2530" + n},'CSE',2) returning id`,
    );
    const cookie = await session("", "student", u!.id);
    const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
    await p
      .context()
      .addCookies([{ name: "sid", value: cookie.split(";")[0].slice(4), url: process.env.ORIGIN! }]);
    await p.goto("/events/" + event.d.slug);
    return p;
  };
  const a = await member(1);
  await a.fill("[name=team]", "Comets");
  await a
    .getByRole("button", { name: "Create team" })
    .locator("xpath=ancestor::form")
    .locator('[name="_consent"]')
    .check();
  await a.getByRole("button", { name: "Create team" }).click();
  const code = await a.locator("strong.notice").innerText();
  const b = await member(2);
  await b.getByText("Join with an invite").click();
  await b.fill("[name=code]", code);
  await b
    .getByRole("button", { name: "Join team" })
    .locator("xpath=ancestor::form")
    .locator('[name="_consent"]')
    .check();
  await b.getByRole("button", { name: "Join team" }).click();
  await expect(b.locator(".ticket")).toBeVisible();
  await a.reload();
  await expect(a.locator(".ticket")).toBeVisible();
  await a.close();
  await b.close();
});

test("consent links and checkbox labels stay separate on mobile and desktop", async ({ page }) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/signin");
    const row = page.locator(".consent .check-row");
    const link = await page.locator(".consent a").boundingBox();
    const box = await row.locator("input").boundingBox();
    const text = await row.locator("span").boundingBox();
    expect(box!.y).toBeGreaterThan(link!.y + link!.height);
    expect(text!.x).toBeGreaterThan(box!.x + box!.width);
    expect(text!.x + text!.width).toBeLessThanOrEqual(width);
    await row.locator("span").click();
    await expect(row.locator("input")).toBeChecked();
    await row.locator("input").press("Space");
    await expect(row.locator("input")).not.toBeChecked();
  }
});

test("admins can draft and publish structured event reports without exposing drafts", async ({ page, browser }) => {
  const { session } = await import("../lib/auth");
  const operator = await one(sql`select id from admins where username='operator'`);
  const cookie = await session("", "admin", operator!.id);
  await page.context().addCookies([
    { name: "sid", value: cookie.split(";")[0].slice(4), url: process.env.ORIGIN! },
  ]);
  const event = await add("events", {
    title: "Report demonstration",
    slug: "report-demonstration",
    description: "Completed workshop",
    venue: "Campus",
    starts: local(Date.now() - 7200000),
    ends: local(Date.now() - 3600000),
    mode: "None",
    published: "yes",
  });
  const path = "/admin/events/" + event.id;
  const publicPage = await browser.newPage({
    baseURL: process.env.ORIGIN,
    viewport: { width: 360, height: 780 },
    reducedMotion: "reduce",
  });
  try {
    await page.goto(path);
    await page.locator(".event-report-editor > summary").click();
    const sections = page.locator("[data-report-list] > [data-report-row]");
    await expect(sections).toHaveCount(3);
    await sections.nth(0).locator('[name="reportSectionTitle"]').fill("Event overview");
    await sections.nth(0).locator('[name="reportSectionBody"]').fill("Verified post-event overview");
    await sections.nth(1).locator('[name="reportSectionBody"]').fill("120");
    await sections.nth(2).getByRole("button", { name: "Remove section" }).click();
    await expect(sections).toHaveCount(2);
    await page.getByRole("button", { name: "Add section", exact: false }).click();
    await expect(sections).toHaveCount(3);
    await sections.nth(2).locator('[name="reportSectionTitle"]').fill("Winning teams");
    await sections.nth(2).locator('[name="reportSectionType"]').selectOption("list");
    await sections.nth(2).locator('[name="reportSectionBody"]').fill("Example Team");
    await sections.nth(2).getByRole("button", { name: "Move section up" }).click();
    await expect(sections.nth(1).locator('[name="reportSectionTitle"]')).toHaveValue("Winning teams");
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect.poll(async () => JSON.parse((await get("events", event.id))?.d.report || "{}").published).toBe(false);
    await publicPage.goto("/events/report-demonstration");
    await expect(publicPage.locator("#event-highlights")).toHaveCount(0);
    await publicPage.goto("/events");
    const card = publicPage.locator(".event-card").filter({ hasText: "Report demonstration" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("link", { name: "Event highlights" })).toHaveCount(0);

    await page.goto(path);
    await expect(sections).toHaveCount(3);
    await expect(sections.nth(0).locator('[name="reportSectionBody"]')).toHaveValue("Verified post-event overview");
    await expect(sections.nth(1).locator('[name="reportSectionTitle"]')).toHaveValue("Winning teams");
    await page.locator('[name="reportPublished"]').check();
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect.poll(async () => JSON.parse((await get("events", event.id))?.d.report || "{}").published).toBe(true);
    await publicPage.reload();
    await expect(card).toContainText("120");
    await card.getByRole("link", { name: "Event highlights" }).click();
    await expect(publicPage.locator("#event-highlights")).toBeVisible();
    await expect(publicPage.getByText("Example Team", { exact: true })).toBeVisible();
    await expect(publicPage.locator(".flexible-report-section h3")).toHaveText(["Event overview", "Winning teams", "Participants"]);
    for (const width of [320, 768, 1440]) {
      await publicPage.setViewportSize({ width, height: 800 });
      expect(await publicPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await publicPage.evaluate(axe.source);
    const issues = await publicPage.evaluate(async () => {
      const result = await (window as typeof window & { axe: typeof axe }).axe.run("#event-highlights", {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      });
      return result.violations.map((violation) => violation.id);
    });
    expect(issues).toEqual([]);
    await page.goto(path);
    await page.locator('[name="reportPublished"]').uncheck();
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect.poll(async () => JSON.parse((await get("events", event.id))?.d.report || "{}").published).toBe(false);
    await publicPage.reload();
    await expect(publicPage.locator("#event-highlights")).toHaveCount(0);
    await page.goto(path);
    page.on("dialog", (dialog) => dialog.accept());
    for (let i = 0; i < 3; i++) await sections.first().getByRole("button", { name: "Remove section" }).click();
    await expect(sections).toHaveCount(0);
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect.poll(async () => JSON.parse((await get("events", event.id))?.d.report || "{}").sections).toEqual([]);
    await page.goto(path);
    await expect(sections).toHaveCount(0);
    await page.getByRole("button", { name: "Add section", exact: false }).click();
    await expect(sections).toHaveCount(1);
    await expect(sections.first().locator('[name="reportSectionTitle"]')).toHaveValue("");
    await expect(sections.first().locator('[name="reportSectionBody"]')).toHaveValue("");
  } finally {
    await publicPage.close();
  }
});

test("public showcase follows published people, motion preferences and direct links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const member = (name: string) =>
    add("people", { group: "Team", name, post: "Coordinator", branch: "CSE", year: "2", published: "yes" });
  const a = await member("Showcase One");
  const b = await member("Showcase Two");
  try {
    await page.goto("/team");
    await expect(page.locator(".is-pinned")).toBeVisible();
    const visible = page.locator("[data-roster] .profile:visible");
    await expect(visible).toHaveCount(1);
    // Sample the transition itself. An instant swap can also pass a final-text assertion.
    const incoming = page.locator("#person-" + b.id);
    await incoming.evaluate((card) => {
      const frames = new Set<string>();
      const observer = new MutationObserver(() => {
        const style = getComputedStyle(card);
        if (card.hasAttribute("hidden") || style.transform === "none" || Number(style.opacity) >= 1) return;
        for (const child of card.children) {
          const part = getComputedStyle(child);
          if (part.transform !== "none" || part.opacity !== "1" || part.clipPath !== "none") return;
        }
        frames.add(style.transform);
        if (frames.size >= 3) {
          card.dataset.movedTogether = "yes";
          observer.disconnect();
        }
      });
      observer.observe(card, { attributeFilter: ["style"] });
    });
    await page.getByRole("button", { name: "Showcase Two", exact: true }).click();
    await expect(incoming).toHaveAttribute("data-moved-together", "yes");
    await expect(visible.locator("h3")).toHaveText(["Showcase Two"]);
    await expect(page.locator(".crew-controls,.crew-status,.crew-index")).toHaveCount(0);
    await page.keyboard.press("Home");
    await expect(visible.locator("h3")).toHaveText(["Showcase One"]);
    await page.keyboard.press("End");
    await expect(visible.locator("h3")).toHaveText(["Showcase Two"]);
    await page.goto("/team#person-" + b.id);
    await expect(page.locator("#person-" + b.id)).toBeInViewport();
    await page.goto("/events");
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/team");
    await expect(page.locator(".crew-track.is-showcase")).toBeVisible();
    await expect(page.locator(".is-pinned")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(visible).toHaveCount(2);
    await page.goto("/admin");
    await expect(page.locator("main[data-public],link[href='/public-view.css']")).toHaveCount(0);
  } finally {
    for (const person of [a, b]) await update(person, { ...person.d, published: "" });
  }
});

test("faculty and a single alumnus get full introductions, then alumni share the team navigation", async ({
  page,
}) => {
  const alumni = (name: string, published: string) =>
    add("people", {
      group: "Alumni",
      name,
      post: "President",
      graduation: "2021",
      company: "Engineering",
      bio: "Alumni biography.",
      published,
    });
  const a = await alumni("First Graduate", "yes");
  const b = await alumni("Second Graduate", "");
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/team");
    await expect(page.locator(".people-feature .profile").first()).toBeVisible();
    await page.goto("/alumni");
    const single = page.locator(".people-feature .profile");
    await expect(single.locator("h3")).toHaveText("First Graduate");
    await expect(single.locator("small")).toHaveText("President · 2021");
    await expect(single.locator(".initial")).toHaveText("FG");
    await expect(page.locator(".crew-track")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("Second Graduate");

    await update(b, { ...b.d, published: "yes" });
    await page.reload();
    const rail = page.getByRole("group", { name: "Alumni", exact: true });
    await expect(rail.getByRole("button")).toHaveCount(2);
    const visible = page.locator('[data-roster="alumni"] .profile:visible h3');
    await rail.getByRole("button", { name: "Second Graduate" }).click();
    await expect(visible).toHaveText(["Second Graduate"]);
    await page.keyboard.press("Home");
    await expect(visible).toHaveText(["First Graduate"]);
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(page.locator(".is-pinned")).toHaveCount(0);
    await rail.getByRole("button", { name: "Second Graduate" }).click();
    await expect(visible).toHaveText(["Second Graduate"]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(visible).toHaveCount(2);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/alumni#person-" + b.id);
    await expect(page.locator("#person-" + b.id)).toBeInViewport();

    await update(b, { ...b.d, published: "" });
    await page.goto("/alumni");
    await page.reload();
    await expect(single.locator("h3")).toHaveText("First Graduate");
    await update(a, { ...a.d, published: "" });
    await page.reload();
    await expect(page.locator("main .empty")).toHaveText("No alumni profiles have been published yet.");
  } finally {
    for (const person of [a, b]) await update(person, { ...person.d, published: "" });
  }
});

test("remembered student can reopen, rotate, revoke another device and sign out", async ({ page, browser }) => {
  const { session, who } = await import("../lib/auth");
  const email = "remember@example.org";
  const student = (await one(sql`insert into students(email,name,roll,branch,year)
    values(${email},'Remembered Student','25378','CSE',2) returning id`))!;
  await page.goto("/signin");
  await page.fill("[name=email]", email);
  await submit(page);
  await expect(page).toHaveURL(/signin\/code/);
  const job = await one<{ payload: string }>(
    sql`select payload from jobs where category='Student sign-in' order by id desc limit 1`,
  );
  const remember = page.getByRole("checkbox", { name: /30 days/ });
  await expect(remember).not.toBeChecked();
  await remember.check();
  await page.fill("[name=email]", email);
  await page.fill("[name=code]", JSON.parse(open(job!.payload)).body.split(" is ")[1].split(".")[0]);
  await submit(page);
  await expect(page).toHaveURL(/dashboard$/);
  const saved = (await page.context().cookies()).find((c) => c.name === "sid")!;
  expect(saved.httpOnly).toBe(true);
  expect(saved.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 86400);
  await page.close();

  // Restore only the persistent cookie in a new browser context, without the CSRF seed.
  await rows(sql`update sessions set rotated_at=now()-interval '5 hours' where student=${student.id}`);
  const second = (await session("", "student", student.id)).split(";")[0].slice(4);
  const reopened = await browser.newPage({ viewport: { width: 320, height: 740 } });
  try {
    await reopened.context().addCookies([saved]);
    await reopened.goto("/dashboard");
    await expect(reopened.locator("main")).toContainText("Remembered Student");
    await expect.poll(async () => (await reopened.context().cookies()).find((c) => c.name === "sid")?.value).not.toBe(saved.value);
    expect(await who(saved.value)).toEqual({});
    await reopened.locator("#devices summary").click();
    await expect(reopened.locator("#devices")).toContainText("This device");
    expect(await reopened.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    reopened.once("dialog", (dialog) => dialog.accept());
    await reopened.getByRole("button", { name: "Sign out this device" }).click();
    await expect.poll(async () => (await who(second)).student).toBeUndefined();
    await expect(reopened.locator("#devices summary")).toContainText("(1)");
    await reopened.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(reopened).toHaveURL(process.env.ORIGIN! + "/");
    await reopened.goto("/dashboard");
    await expect(reopened).toHaveURL(/signin$/);
  } finally {
    await reopened.close();
  }
});

test("E-Talks separates sessions and privately accepts guest speaker proposals", async ({ page }) => {
  const talk = {
    title: "First customers", description: "A founder conversation", venue: "Hall",
    speaker: "Guest founder", speakerRole: "Founder, Example", etalk: "yes",
    recording: "https://www.youtube.com/watch?v=example1234",
    starts: local(Date.now() + 3600000), ends: local(Date.now() + 7200000),
    mode: "None", published: "yes",
  };
  await add("events", { ...talk, slug: "first-customers" });
  await add("events", { ...talk, slug: "hidden-talk", title: "Hidden talk", published: "" });
  await add("events", { ...talk, slug: "early-sales", title: "Early sales",
    starts: local(Date.now() - 7200000), ends: local(Date.now() - 3600000) });
  await page.goto("/");
  await expect(page.locator(".talk-feature")).toContainText("Guest founder");
  await page.goto("/e-talks");
  await expect(page.locator(".event-card")).toHaveCount(2);
  await expect(page.locator("main")).not.toContainText("Hidden talk");
  await expect(page.getByText("Watch on YouTube")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.fill('[name="speaker"]', "Private applicant");
  await page.fill('[name="email"]', "guest@example.org");
  await page.fill('[name="title"]', "Product interviews");
  await page.fill('[name="concept"]', "How to ask better questions");
  await submit(page);
  await expect(page.locator("h2")).toContainText("Speaker proposal received");
  const proposal = await one(sql`select * from records where kind='ideas' and d->>'speaker'='Private applicant'`);
  expect(proposal?.d.title).toBe("E-Talks · Product interviews");
  await page.goto("/e-talks");
  await expect(page.locator("main")).not.toContainText("Private applicant");
});

test("E-Talks admin can turn an ordinary event into a published session", async ({ page }) => {
  const { session } = await import("../lib/auth");
  const operator = await one(sql`select id from admins where username='operator'`);
  const cookie = await session("", "admin", operator!.id);
  await page.context().addCookies([
    { name: "sid", value: cookie.split(";")[0].slice(4), url: process.env.ORIGIN! },
  ]);
  const event = await add("events", {
    title: "Founders in hardware", slug: "founders-in-hardware", description: "Rapid prototyping",
    venue: "Campus", mode: "None", published: "yes",
    starts: local(Date.now() - 7200000), ends: local(Date.now() - 3600000),
  });
  await page.goto("/admin/events/" + event.id);
  await page.getByText("E-Talks speaker and recording", { exact: true }).click();
  await page.check('[name="etalk"]');
  await page.fill('[name="speaker"]', "Hardware founder");
  await page.fill('[name="recording"]', "https://youtu.be/example1234");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(async () => (await get("events", event.id))?.d.etalk).toBe("yes");
  await page.goto("/e-talks");
  await expect(page.locator("main")).toContainText("Hardware founder");
});

test("admin builds an internal form and a student registers from the event card", async ({ page, browser }) => {
  const {session} = await import("../lib/auth");
  const op = await one(sql`select id from admins where username='operator'`);
  const adminCookie = await session("", "admin", op!.id);
  await page.context().addCookies([{name:"sid",value:adminCookie.split(";")[0].slice(4),url:process.env.ORIGIN!}]);
  const event = await add("events", {
    title:"Prototype lab", slug:"prototype-lab", venue:"CSA Hall", description:"Student product workshop",
    starts:local(Date.now()+3600000),ends:local(Date.now()+7200000),mode:"Internal",capacity:"20",published:"yes"
  });
  await page.goto("/admin/events/"+event.id);
  await page.locator(".reg-builder summary").click();
  await page.getByRole("button",{name:"+ Mobile number"}).click();
  await page.getByRole("button",{name:"+ MCQ"}).click();
  const question = page.locator(".reg-question").last();
  await question.getByLabel("Question title").fill("Track");
  await question.locator("textarea").fill("Hardware\nSoftware");
  await page.getByRole("button",{name:"Save changes",exact:true}).click();
  await expect.poll(async () => (await get("events",event.id))?.d.registrationForm).toContain("Hardware");
  const u = await one(sql`insert into students(email,name,roll,branch,year) values('lab@example.org','Builder','25399','CSE',2) returning id`);
  const studentCookie = await session("","student",u!.id);
  const p = await browser.newPage({viewport:{width:360,height:780}});
  try {
    await p.context().addCookies([{name:"sid",value:studentCookie.split(";")[0].slice(4),url:process.env.ORIGIN!}]);
    await p.goto("/events");
    const card = p.locator(".event-card").filter({hasText:"Prototype lab"});
    await card.getByRole("link",{name:"Register now"}).click();
    await p.fill('[name="answer0"]',"9876543210");
    await p.getByLabel("Hardware").check();
    await p.locator('[name="_consent"]').check();
    await p.getByRole("button",{name:"Register",exact:true}).click();
    await expect(p.locator(".ticket")).toBeVisible();
    const row = await one(sql`select * from records where kind='attendance' and parent=${event.id}`);
    expect(JSON.parse(row!.d.answers).Track).toBe("Hardware");
    await page.goto("/admin/attendance/"+row!.id);
    await expect(page.locator("main")).toContainText("9876543210");
  } finally { await p.close(); }
});

test("director places a Canva certificate and manages event teams from their overview", async ({page, request}) => {
  const {session} = await import("../lib/auth");
  const sharp = (await import("sharp")).default;
  const {readFile} = await import("node:fs/promises");
  const operator = await one(sql`select id from admins where username='operator'`);
  const cookie = await session("", "admin", operator!.id);
  await page.context().addCookies([{name:"sid",value:cookie.split(";")[0].slice(4),url:process.env.ORIGIN!}]);
  const event = await add("events", {
    title:"Canva lab",slug:"canva-lab",description:"Workshop",venue:"Hall",mode:"Internal",capacity:"4",teamSize:"2",published:"yes",
    starts:local(Date.now()+3600000),ends:local(Date.now()+7200000),
  });
  const person = await one(sql`insert into students(email,name,roll,branch,year) values('canvalab@example.org','Pending Captain','CANVALAB','CSE',2) returning id`);
  await add("rosters",{team:"Circuit",role:"Captain",name:"Pending Captain",code:"testcode0001",answers:'{"Idea":"Smart irrigation"}'}, person!.id,event.id);
  await page.goto("/admin/events/"+event.id);
  await page.getByText("Certificate template",{exact:true}).click();
  const image = await sharp({create:{width:1200,height:840,channels:3,background:"#f7f5ef"}}).png().toBuffer();
  await page.locator('[name="certificateImage"]').setInputFiles({name:"canva.png",mimeType:"image/png",buffer:image});
  await expect(page.locator(".certificate-canvas")).toBeVisible();
  await page.getByRole("button",{name:"Place name",exact:true}).click();
  const box = await page.locator(".certificate-canvas").boundingBox();
  await page.locator(".certificate-canvas").click({position:{x:box!.width*0.5,y:box!.height*0.4}});
  await page.getByRole("button",{name:"Save certificate template"}).click();
  await expect.poll(async () => (await get("events",event.id))?.d.certificateTemplate).toBeTruthy();
  const preview = await page.request.get("/download/"+event.id+"?certificate-preview=1");
  expect(preview.status()).toBe(200);
  expect((await preview.body()).subarray(0,5).toString()).toBe("%PDF-");
  expect((await request.get("/download/"+event.id+"?certificate-background=1")).status()).toBe(404);
  await page.getByRole("link",{name:"Registrations and teams",exact:true}).click();
  await expect(page.locator(".event-reg-stats")).toContainText("Pending teams");
  await page.locator(".event-team > summary").click();
  await expect(page.locator(".event-team")).toContainText("Smart irrigation");
  const download = page.waitForEvent("download");
  await page.getByRole("button",{name:"Download registration sheet (CSV)"}).click();
  const file = await download;
  const csv = await readFile((await file.path())!,"utf8");
  expect(csv).toContain("Pending team");
  expect(csv).toContain("Smart irrigation");
  await page.locator(".event-team .dangerous summary").click();
  await page.locator('.event-team [name="confirmDelete"]').fill("DELETE");
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Remove team",exact:true}).click();
  await expect(page.locator("main")).toContainText("No registrations yet.");
});
