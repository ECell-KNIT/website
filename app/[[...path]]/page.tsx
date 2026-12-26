import { mailEnabled } from "../../lib/provider";
import { privacyRequests } from "../../lib/consent";
import { publicPage } from "../../lib/public-cache";
import { Enhance } from "../enhance";
import { cache, type ReactNode } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { existsSync } from "node:fs";
import type { Metadata } from "next";
import { z } from "zod";
import { takeDraft } from "../../lib/retry";
import { adminEmailAddress, who } from "../../lib/auth";
import { origin, local, limit, formToken } from "../../lib/core";
import { type Data, sql, one } from "../../lib/db";
import { settings } from "../../lib/catalog";
import {
  Header,
  Footer,
  home,
  events,
  people,
  ideas,
  recruitment,
  names,
  blurbs,
} from "../../lib/public";
import { directory, resources, blog } from "../../lib/extensions";
import { workspace } from "../../lib/editor";
import { credentials, shell } from "../../lib/admin";
import { Form, Field, type View } from "../../lib/ui";
import { dashboard, signin, verification } from "../../lib/dashboard";
type Props = {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
const extra: Data = {
  "/signin": "Student sign-in",
  "/signin/code": "Enter your code",
  "/dashboard": "Dashboard",
  "/dashboard/pitch": "Submit a startup",
  "/dashboard/profile": "Student profile",
  "/dashboard/finder": "Co-founder profile",
  "/connect": "Co-founder finder",
  "/ideas/track": "Track an idea",
};
const read = cache(async (path: string) => {
  const [, base, slug] = path.split("/"),
    kind = base === "blog" ? "posts" : base;
  const cached = await publicPage(path, (await cookies()).has("sid"));
  const site = cached?.site ?? (await settings());
  const item =
    ["events", "posts", "startups"].includes(kind) && slug && path.split("/").length === 3
      ? await one(
          sql`select * from records where kind=${kind} and d->>'slug'=${slug} and d->>'published'='yes' and (kind<>'posts' or d->>'starts'<=${local()})`,
        )
      : undefined;
  const title =
    item?.d.title ||
    item?.d.name ||
    names[path] ||
    extra[path] ||
    ({ admin: "Council", verify: "Certificate verification", newsletter: "Newsletter" } as Data)[base];
  return { title, item, site, lists: cached?.lists };
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const path = "/" + ((await params).path || []).join("/"),
    { title, item, site } = await read(path);
  const full =
    path === "/"
      ? "E-Cell KNIT · Entrepreneurship Cell, KNIT Sultanpur"
      : (title || "Page not found") + " · E-Cell KNIT";
  if (!names[path] && !item) return { title: full, robots: { index: false, follow: false } };
  const description = (
    item?.d.tagline ||
    item?.d.description ||
    item?.d.body ||
    blurbs[path] ||
    site.homepage.intro
  ).slice(0, 200);
  const url = origin() + path,
    banner = existsSync("public/og-banner.jpg");
  const images = [
    {
      url:
        origin() +
        (item?.d.photo ? "/images/" + item.d.photo : banner ? "/og-banner.jpg" : "/knit.webp"),
      alt: title,
      ...(!item?.d.photo && banner ? { width: 1200, height: 630 } : {}),
    },
  ];
  return {
    title: full,
    description,
    ...(path === "/" && process.env.GOOGLE_SITE_VERIFICATION
      ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
      : {}),
    alternates: { canonical: url },
    openGraph: {
      url,
      title: full,
      siteName: "E-Cell KNIT",
      type: item?.kind === "posts" ? "article" : "website",
      description,
      images,
    },
    twitter: { card: "summary_large_image", title: full, description, images },
  };
}
export default async function Page({ params, searchParams }: Props) {
  const segments = (await params).path || [],
    path = "/" + segments.join("/"),
    [base, k, key, proof] = segments;
  if (
    !z
      .array(z.string().regex(/^[\w-]{1,120}$/))
      .max(4)
      .safeParse(segments).success
  )
    notFound();
  const jar = await cookies(),
    identity = await who(jar.get("sid")?.value || "");
  const { title, item, site, lists } = await read(path);
  const q: Data = Object.create(null);
  for (const [name, val] of Object.entries(await searchParams))
    if (typeof val === "string" && val.length <= 100 && /^[a-z]+$/.test(name)) q[name] = val;
  if (q.parent && !z.uuid().safeParse(q.parent).success) notFound();
  const v: View = { ...identity, path, site, lists, seed: jar.get("seed")?.value || "", query: q };
  if (q.retry) v.draft = takeDraft(v.seed, jar.get("sid")?.value || "", path, q.retry);
  let body: ReactNode;
  if (base === "admin") {
    if (v.student) {
      body = (
        <section className="wrap inner narrow account-switch">
          <div className="label">Council administration</div>
          <h1>Student account active</h1>
          <p>Sign out to use your council account, or open a private window to stay signed in here.</p>
          <Form v={v} op="logout" button="Sign out and continue">
            <input type="hidden" name="destination" value="council" />
          </Form>
          <a className="textlink" href="/dashboard">Back to dashboard</a>
        </section>
      );
    } else if (!v.admin) {
      if (
        path !== "/admin" &&
        !(v.pending && (path === "/admin/verify" || path === "/admin/verify/email"))
      )
        redirect("/admin");
      if (path === "/admin/verify/email" && !adminEmailAddress(v.pending)) redirect("/admin/verify");
      body = credentials(v);
    } else {
      if (k === "verify") redirect("/admin");
      if (proof) notFound();
      body = await shell(v, k, k ? await workspace(v, k, key) : null);
    }
  } else if (!base) body = await home(v);
  else {
    if (!title) notFound();
    if (path === "/team" || path === "/alumni") body = await people(base === "alumni", lists?.people);
    else if (base === "events" || path === "/e-talks") body = await events(v, item);
    else if (path === "/ideas") body = ideas(v);
    else if (path === "/ideas/track")
      body = (
        <Form v={v} className="narrow panel" op="track" button="Check status">
          <Field name="code" label="Tracking code" max={100} />
        </Form>
      );
    else if (path === "/recruitment") body = await recruitment(v);
    else if (path === "/privacy")
      body = (
        <section className="privacy-copy">
          <p>{site.privacy.notice}</p>
          <p>Authorised attendance reviewers can access registration answers and slides. Teammates see names only.
            We email the captain when someone joins. Registration answers and slides follow our cleanup period after the event. You can request removal using the contact below.</p>
          <p>We keep E-Talks proposals with event ideas for council review and follow-up.
            We ask separately before publishing a speaker profile.</p>
          <h2>Privacy requests</h2>
          {v.student && site.contact.email && mailEnabled() && (
            <>
              {q.queued === "1" && (
                <p role="status">Request queued for council review. This does not confirm completion.</p>
              )}
              <Form v={v} op="privacy" button="Send privacy request">
                <p>
                  Your account email and request will be sent to the council for follow-up. This does not
                  automatically delete data.
                </p>
                <Field name="kind" label="Request type" options={[...privacyRequests]} />
                <Field name="scope" label="Activity or purpose (no sensitive details)" max={150} />
              </Form>
            </>
          )}
          <p>
            To request access, correction, erasure or withdrawal, or to raise a grievance, contact the
            council
            {site.contact.email ? (
              <>
                {" "}
                at{" "}
                <a
                  className="textlink"
                  href={"mailto:" + site.contact.email + "?subject=Privacy%20request"}
                >
                  {site.contact.email}
                </a>
              </>
            ) : null}{" "}
            or the professor in charge at KNIT Sultanpur. Mention the activity and approximate date.
            Never send passwords or sign-in codes.
          </p>
          <p>
            For forms with a consent checkbox, we record the purpose, notice version and time. Signed-in
            student submissions also include your account ID, except for newsletter and sign-in requests.
            These records are scheduled for cleanup after {limit("RETENTION_DAYS", 180)} days.
          </p>
        </section>
      );
    else if (base === "signin") {
      if (v.student) redirect("/dashboard");
      body = signin(v);
    } else if (base === "dashboard" || base === "connect") {
      if (!v.student) redirect("/signin");
      body = await dashboard(v, jar.get("sid")?.value || "");
    } else if (["startups", "mentors", "sponsors"].includes(base)) body = await directory(v, item);
    else if (base === "blog") body = await blog(v, item);
    else if (base === "resources") body = await resources(v);
    else if (base === "verify" && k && !key) body = await verification(k);
    else if (
      base === "newsletter" &&
      ["confirm", "remove"].includes(k) &&
      z.uuid().safeParse(key).success &&
      proof
    )
      body = (
        <Form
          v={v}
          op={[k, key, proof].join(":")}
          button={k === "confirm" ? "Confirm subscription" : "Unsubscribe"}
        />
      );
    else notFound();
    body = (
      <section className="wrap inner">
        {base !== "events" && base !== "e-talks" && (
          <>
            <div className="label">{base === "recruitment" ? "Council recruitment" : "E-Cell KNIT"}</div>
            <h1>
              {path === "/team" ? "Our team" : path === "/recruitment" ? "Join the council" : title}
              <span>.</span>
            </h1>
          </>
        )}
        {body}
      </section>
    );
  }
  const surface = base === "e-talks" ? "events" : !base ? "home" : [
    "team", "alumni", "events", "ideas", "recruitment", "signin", "startups",
    "mentors", "sponsors", "blog", "resources", "privacy",
  ].includes(base) ? base : undefined;
  return (
    <>
      {surface && <link rel="stylesheet" href="/public-view.css" precedence="public-view" />}
      {!base && (
        // Data only, not executed. "<" is escaped so council text cannot close the tag.
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  name: "E-Cell KNIT",
                  alternateName: ["ECell KNIT", "Entrepreneurship Cell KNIT Sultanpur"],
                  url: origin() + "/",
                },
                {
                  "@type": "Organization",
                  name: "E-Cell KNIT",
                  alternateName: "Entrepreneurship Cell, KNIT Sultanpur",
                  url: origin() + "/",
                  logo: origin() + "/apple-touch-icon.png",
                  sameAs: [site.contact.instagram, site.contact.linkedin, site.contact.youtube].filter(
                    Boolean,
                  ),
                },
              ],
            }).replaceAll("<", "\\u003c"),
          }}
        />
      )}
      <Header v={v} />
      <main id="main" tabIndex={-1} data-public={surface}>
        {q.ok === "1" && (
          <p className="wrap notice" role="status" aria-live="polite">
            Changes saved.
          </p>
        )}
        {body}
      </main>
      {base !== "admin" && <Footer v={v} />}
      <Enhance
        home={path === "/"}
        scan={path === "/admin/attendance/scan" && !!v.admin}
        rotation={v.student && v.rotate && base !== "admin" ? formToken(v.seed, "rotate") : undefined}
      />
    </>
  );
}
