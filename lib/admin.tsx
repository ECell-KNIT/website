import { adminEmailAddress, can } from "./auth";
import { sections, ist, local } from "./core";
import { rows, sql } from "./db";
import { Form, Field, type View, empty } from "./ui";
import type { ReactNode } from "react";
export function credentials(v: View) {
  const otp = (v.path === "/admin/verify" || v.path === "/admin/verify/email") && v.pending;
  const address = adminEmailAddress(v.pending);
  const emailMode = v.path === "/admin/verify/email" && !!address;
  const maskedAddress = address && address.slice(0, 1) + "…@" + address.split("@").pop();
  return (
    <section className="wrap inner narrow">
      <div className="label">Council administration</div>
      <h2>{otp ? "Verify sign-in" : "Council sign-in"}</h2>
      {emailMode && (
        <Form v={v} op="admin_email_send" className="panel" button="Send email code">
          <p>
            Send a single-use code to {maskedAddress}. Your password verification session expires after
            five minutes.
          </p>
          {v.query.sent === "1" && (
            <p role="status">Code requested. Check your inbox and spam folder.</p>
          )}
        </Form>
      )}
      <Form
        v={v}
        op={emailMode ? "admin_email_verify" : otp ? "otp" : "password"}
        className="panel"
        button={otp ? "Verify" : "Continue"}
      >
        {otp ? (
          <Field
            name="code"
            label={emailMode ? "Email OTP" : "Authenticator code"}
            max={6}
            help={
              emailMode
                ? "Enter the six digits sent to your configured email."
                : "Enter six digits from your authenticator."
            }
          />
        ) : (
          <>
            <Field name="username" label="Username" />
            <Field name="password" label="Password" type="password" max={256} />
          </>
        )}
      </Form>
      {otp && address && (
        <p>
          <a className="textlink" href={emailMode ? "/admin/verify" : "/admin/verify/email"}>
            {emailMode ? "Use authenticator instead" : "Use email OTP instead"}
          </a>
        </p>
      )}
      {otp && (
        <a className="textlink" href="/admin">
          Start over
        </a>
      )}
    </section>
  );
}
export async function shell(v: View, kind: string, content: ReactNode) {
  const a = v.admin!;
  const allowed = Object.keys(sections).filter((k) => can(a, k));
  const cards: ReactNode[] = [];
  let history: { section: string; action: string; created: Date }[] = [];
  if (!kind) {
    const filters: Record<string, string> = {
      applications: "New",
      pitches: "Submitted",
      ideas: "Received",
      events: "Upcoming",
      requests: "Requested",
      reports: "Open",
      jobs: "Failed",
    };
    const counts = await rows<{ kind: string; state: string; n: number }>(
      sql`select kind,d->>'status' state,count(*)::int n from records where kind in ('pitches','applications','ideas','requests','reports') group by 1,2 union all select 'events','Upcoming',count(*) from records where kind='events' and d->>'published'='yes' and d->>'starts'>=${local()} union all select 'jobs','Failed',count(*) from jobs where state='Failed'`,
    );
    for (const k of allowed.filter((k) => filters[k])) {
      const state = filters[k];
      cards.push(
        <a className="panel" key={k} href={"/admin/" + k + "?status=" + state}>
          <strong>{counts.find((c) => c.kind === k && c.state === state)?.n || 0}</strong>
          {state} · {sections[k]}
        </a>,
      );
    }
    history = await rows<(typeof history)[number]>(
      sql`select * from activity where staff=${a.id} order by created desc limit 5`,
    );
  }
  // Rarely used screens stay available, but out of the main menu.
  const settings = ["students", "jobs", "academic"].filter((k) => allowed.includes(k));
  // Categories are managed from Resources, so they need no menu entry of their own.
  const nested = allowed.includes("resources") ? "categories" : "";
  const active = v.path.split("/")[2] ?? "";
  const current = active === nested ? "resources" : active;
  const item = (k: string) => (
    <a
      key={k}
      aria-current={current === k ? "page" : undefined}
      href={"/admin" + (k ? "/" + k : "")}
    >
      {sections[k] || "Overview"}
    </a>
  );
  return (
    <div className="council wrap">
      <aside>
        <details open>
          <summary>Menu</summary>
          <nav aria-label="Council">
            {["", ...allowed.filter((k) => k !== nested && !settings.includes(k))].map(item)}
            {settings.length > 0 && (
              <details open={settings.includes(current)}>
                <summary>Settings</summary>
                {settings.map(item)}
              </details>
            )}
          </nav>
        </details>
        <Form v={v} op="logout" button="Sign out" />
      </aside>
      <section>
        <div className="label">Council administration</div>
        <h1>
          {sections[kind] || "Overview"}
          <span>.</span>
        </h1>
        {kind ? (
          content
        ) : (
          <>
            <div className="cards">{cards}</div>
            {!allowed.length && empty("No sections have been assigned to this account.")}
            <h2>My recent actions</h2>
            {history
              .filter((x) => allowed.includes(x.section))
              .map((x) => (
                <p key={x.created.toISOString() + x.action + x.section}>
                  {x.action} · {sections[x.section]} · {ist(x.created)}
                </p>
              ))}
            {!history.length && empty("Your recent changes will appear here.")}
          </>
        )}
      </section>
    </div>
  );
}
