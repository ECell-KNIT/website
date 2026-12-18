import { can } from "./auth";
import { sections, ist, local } from "./core";
import { rows, sql } from "./db";
import { Form, Field, type View, empty } from "./ui";
import type { ReactNode } from "react";
export function credentials(v: View) {
  const otp = v.path === "/admin/verify" && v.pending;
  return (
    <section className="wrap inner narrow">
      <div className="label">Council administration</div>
      <h2>{otp ? "Verify sign-in" : "Council sign-in"}</h2>
      <Form v={v} op={otp ? "otp" : "password"} className="panel" button={otp ? "Verify" : "Continue"}>
        {otp ? (
          <Field
            name="code"
            label="Authenticator code"
            max={6}
            help="Enter six digits from your authenticator."
          />
        ) : (
          <>
            <Field name="username" label="Username" />
            <Field name="password" label="Password" type="password" max={256} />
          </>
        )}
      </Form>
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
  return (
    <div className="council wrap">
      <aside>
        <details open>
          <summary>Menu</summary>
          <nav aria-label="Council">
            {["", ...allowed].map((k) => (
              <a
                key={k}
                aria-current={v.path === "/admin" + (k ? "/" + k : "") ? "page" : undefined}
                href={"/admin" + (k ? "/" + k : "")}
              >
                {sections[k] || "Overview"}
              </a>
            ))}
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
