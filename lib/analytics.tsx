import { notFound } from "next/navigation";
import { can } from "./auth";
import { local, ist } from "./core";
import { sql, rows, one } from "./db";
import type { View } from "./ui";

type Count = { label: string; n: number };
type Stats = { visits: number; unique_people: number; admitted: number; waiting: number; teams: number };
type EventRow = { id: string; title: string; ends: string; visits: number; admitted: number };
const periods: Record<string, string> = { "30": "30 days", "90": "90 days", all: "All time" };

export async function report(period: string) {
  const now = Date.now();
  const since = period === "30" || period === "90" ? now - Number(period) * 86400000 : 0;
  const cutoff = local(since);
  const end = local(now);
  const activity = sql`from records a join records e on e.id=a.parent
    where a.kind='attendance' and e.kind='events' and e.d->>'published'='yes' and e.d->>'mode'='Internal'
    and e.d->>'ends' between ${cutoff} and ${end}`;
  const [summary, events, branches, years, pitches, applications] = await Promise.all([
    one<Stats>(sql`select count(*) filter(where a.d->>'status'='Attended')::int visits,
      count(distinct a.owner) filter(where a.d->>'status'='Attended')::int unique_people,
      count(*) filter(where a.d->>'status'<>'Waitlisted')::int admitted,
      count(*) filter(where a.d->>'status'='Waitlisted')::int waiting,
      count(distinct (a.parent,a.d->>'team')) filter(where a.d ? 'team')::int teams ${activity}`),
    rows<EventRow>(sql`select e.id,e.d->>'title' title,e.d->>'ends' ends,
      count(a.id) filter(where a.d->>'status'='Attended')::int visits,
      count(a.id) filter(where a.d->>'status'<>'Waitlisted')::int admitted
      from records e left join records a on a.parent=e.id and a.kind='attendance'
      where e.kind='events' and e.d->>'published'='yes' and e.d->>'mode'='Internal'
      and e.d->>'ends' between ${cutoff} and ${end} group by e.id order by ends desc,e.id`),
    ...["branch", "year"].map((field) =>
      rows<Count>(sql`select a.d->>${field}::text label,count(*)::int n ${activity}
      and a.d->>'status'='Attended' group by 1 order by 2 desc,1`),
    ),
    ...["pitches", "applications"].map((kind) =>
      rows<Count>(sql`select d->>'status' label,count(*)::int n
      from records where kind=${kind} and created>=${new Date(since).toISOString()}::timestamptz group by 1 order by 2 desc,1`),
    ),
  ] as const);
  if (!summary) throw Error("Could not load attendance metrics");
  return { stats: summary, events, branches, years, pitches, applications };
}
const percent = (n: number, total: number) => (total ? Math.round((n * 100) / total) + "%" : "—");
function breakdown(title: string, items: Count[]) {
  const total = items.reduce((sum, row) => sum + row.n, 0);
  return (
    <section className="report-block">
      <h2>
        {title} <span>· {total}</span>
      </h2>
      {!total && <p>No data in this period.</p>}
      {items.map((row) => (
        <div key={row.label} className="report-line">
          <div>{row.label}</div>
          <strong>
            {row.n} · {percent(row.n, total)}
          </strong>
          <progress value={row.n} max={total} aria-label={title + " " + row.label} />
        </div>
      ))}
    </section>
  );
}
export async function Analytics(v: View) {
  if (!can(v.admin, "analytics")) notFound();
  const period = Object.hasOwn(periods, v.query.period) ? v.query.period : "all";
  const { stats: s, events, branches, years, pitches, applications } = await report(period);
  const metrics: Record<string, number | string> = {
    "Completed events": events.length,
    "Confirmed or attended": s.admitted,
    "Unique attendees": s.unique_people,
    "Check-ins": s.visits,
    "Attendance rate": percent(s.visits, s.admitted),
    Waitlisted: s.waiting,
    "Registered teams": s.teams,
  };
  return (
    <div>
      <div className="report-tabs">
        {Object.entries(periods).map(([value, label]) => (
          <a
            href={"/admin/analytics?period=" + value}
            aria-current={value === period ? "page" : undefined}
            key={value}
          >
            {label}
          </a>
        ))}
      </div>
      <div className="label">Event attendance</div>
      <p>
        Published internal events ending in this period (IST). Attendance rate excludes waitlisted
        students. Each person counts once in unique attendees.
      </p>
      <div className="report-stats">
        {Object.entries(metrics).map(([k, n]) => (
          <article key={k}>
            <strong>{n}</strong>
            {k}
          </article>
        ))}
      </div>
      <div className="report-pair">
        {breakdown("Check-ins by branch", branches)}
        {breakdown("Check-ins by study year", years)}
      </div>
      <section className="report-block">
        <h2>Event performance</h2>
        {!events.length && <p>No completed events in this period.</p>}
        {events.map((e) => (
          <div key={e.id} className="report-line">
            <div>
              {e.title} · {ist(e.ends)}
            </div>
            <strong>
              {e.visits}/{e.admitted} · {percent(e.visits, e.admitted)}
            </strong>
            <progress aria-label={e.title + " attendance"} value={e.visits} max={e.admitted || 1} />
          </div>
        ))}
      </section>
      <div className="label">Applications</div>
      <p>Current status of retained submissions created in this period.</p>
      <div className="report-pair">
        {breakdown("Startup submissions", pitches)}
        {breakdown("Recruitment", applications)}
      </div>
    </div>
  );
}
