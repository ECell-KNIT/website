import { RegistrationOverview } from "./event-operations";
import { Analytics } from "./analytics";
import { currentStudent } from "./identity";
import { one, type Student } from "./db";
import { notFound } from "next/navigation";
import { can } from "./auth";
import { inbox, isSetting, state, labelOf } from "./catalog";
import { get, sql, list, rows } from "./db";
import { Field, Form, type View, empty } from "./ui";
import { adminPage } from "./admin-page";
import { id, ist, local, sections } from "./core";
import { Buttons, editor } from "./editor-form";
export async function workspace(v: View, k: string, key?: string) {
  const a = v.admin!,
    q = v.query,
    base = "/admin/" + k;
  if (!can(a, k) || !Object.hasOwn(sections, k) || (key && (isSetting(k) || k === "jobs"))) notFound();
  if (k === "analytics") {
    if (key) notFound();
    return Analytics(v);
  }
  if (k === "students") {
    if (key || a.role !== "director") notFound();
    const student = q.q
      ? await one<Student>(sql`select * from students where roll=${q.q} and program is not null`)
      : undefined;
    const member = student && currentStudent(student);
    return (
      <>
        <form method="get">
          <Field name="q" label="Verified KNIT roll" value={q.q} />
          <button type="submit" className="btn">
            Find student
          </button>
        </form>
        {member ? (
          <>
            <p>
              {member.name} · {member.roll} · {member.branch} ·{" "}
              {member.alumni ? "Alumni" : "Year " + member.year}
            </p>
            {can(a, k, "edit") && (
              <Form v={v} op={"admin:offset:students:" + member.id} button="Save year offset" danger>
                <Field
                  name="offset"
                  type="number"
                  label="Year offset"
                  value={String(member.year_offset)}
                  help="Use -1 for one repeated year, -2 for two, or 0 to reset. The year still advances automatically."
                />
              </Form>
            )}
          </>
        ) : (
          q.q && empty("No verified student found.")
        )}
      </>
    );
  }
  if (k === "jobs") {
    const jobs = await rows<{
      id: string;
      category: string;
      created: Date;
      state: string;
      attempts: number;
      failure: string;
    }>(
      sql`select id,category,created,state,attempts,failure from jobs where (${q.status || ""}='' or state=${q.status || ""}) order by id desc limit 200`,
    );
    return (
      <>
        <p>Latest 200 deliveries. Personal details are hidden.</p>
        {jobs.map((j) => (
          <article className="entry" key={j.id}>
            #{j.id} · {j.category} · {ist(j.created)}
            <small>
              {j.state} · {j.attempts} attempts {j.failure}
            </small>
          </article>
        ))}
        {!jobs.length && empty("No deliveries.")}
      </>
    );
  }
  if (isSetting(k)) return editor(v, k, (await list(k))[0]);
  const create = can(a, k, "create") && !inbox.includes(k);
  if (key === "new" && create) return editor(v, k);
  if (k === "attendance" && key === "scan" && can(a, k, "edit") && id.safeParse(q.parent).success) {
    const e = await get("events", q.parent);
    if (e?.d.mode !== "Internal" || e.d.published !== "yes") notFound();
    return (
      <>
        <h2>{e.d.title}</h2>
        <button type="button" className="btn" id="scan">
          Scan QR ticket
        </button>
        <video muted playsInline hidden />
        <p role="status" id="feedback" />
        <Form v={v} op={"admin:scan:attendance:" + q.parent} button="Check in">
          <Field name="lookup" label="Roll number or scanned ticket" />
        </Form>
      </>
    );
  }
  if (k === "attendance" && key === "teams") {
    if (!can(a, "attendance", "export") || !id.safeParse(q.parent).success) notFound();
    const event = await get("events", q.parent);
    if (!event) notFound();
    return <RegistrationOverview v={v} event={event} />;
  }
  if (key) {
    const item = id.safeParse(key).success ? await get(k, key) : undefined;
    if (!item) notFound();
    return editor(v, k, item);
  }
  const { items, total, order, statuses, roles, unissued, page, pageSize } = await adminPage(
    k,
    q,
    can(a, k, "edit"),
  );
  const parentKind = (
    {
      applications: "rounds",
      attendance: "events",
      requests: "mentors",
      resources: "categories",
    } as Record<string, string>
  )[k];
  const parents = parentKind
    ? (await list(parentKind)).filter(
        (p) => k !== "attendance" || p.d.mode === "Internal",
      )
    : [];
  const exp = can(a, k, "export") && ["applications", "attendance", "ideas"].includes(k);
  const event = parents.find((p) => p.id === q.parent);
  const counts =
    k === "rounds" && can(a, "applications")
      ? await rows<{ parent: string; total: number }>(
          sql`select parent,count(*)::int total from records where kind='applications' group by parent`,
        )
      : [];
  const pageUrl = (n: number) => base + "?" + new URLSearchParams({ ...q, page: String(n) });
  const table = (
    <div data-sort={order ? "" : undefined}>
      {items.map((i) => (
        <article className="entry" key={i.id} data-row="" draggable={order}>
          {order && (
            <>
              <input type="hidden" name="item" value={i.id} />
              <Buttons />
            </>
          )}
          {exp && (
            <input type="checkbox" name="selected" aria-label={"Select " + labelOf(i)} value={i.id} />
          )}
          <a href={base + "/" + i.id}>
            {labelOf(i)}
            <small>
              {[i.d.roll, i.d.role, i.d.group, i.d.starts ? ist(i.d.starts) : "", state(i)]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </a>
          {k === "events" && can(a, "attendance", "export") && i.d.mode === "Internal" && <a href={"/admin/attendance/teams?parent=" + i.id}>Registrations &amp; teams</a>}
          {k === "rounds" && can(a, "applications") && (
            <a href={"/admin/applications?parent=" + i.id}>
              Applications · {counts.find((c) => c.parent === i.id)?.total || 0}
            </a>
          )}
        </article>
      ))}
    </div>
  );
  return (
    <>
      {k === "categories" && can(a, "resources") && (
        <p>
          <a className="textlink" href="/admin/resources">
            ← Back to Resources
          </a>
        </p>
      )}
      {create && (
        <a className="btn" href={base + "/new"}>
          Add entry
        </a>
      )}
      {k === "resources" && can(a, "categories") && (
        <p>
          <a className="textlink" href="/admin/categories">
            Manage categories
          </a>
        </p>
      )}
      <details className="filters" open={!!q.parent || !!q.status}>
        <summary>Filters</summary>
        <form method="get">
          <Field name="q" label="Filter entries" value={q.q} required={false} max={100} />
          {parentKind && (
            <Field
              name="parent"
              label={sections[parentKind]}
              options={Object.fromEntries(parents.map((i) => [i.id, labelOf(i)]))}
              value={q.parent}
              required={false}
            />
          )}
          <Field name="status" label="Status" options={statuses} value={q.status} required={false} />
          {k === "people" && (
            <Field
              name="group"
              label="Group"
              options={["Professor in charge", "Team", "Alumni"]}
              value={q.group}
              required={false}
            />
          )}
          {k === "applications" && (
            <Field name="role" label="Post" options={roles} value={q.role} required={false} />
          )}
          {inbox.includes(k) && (
            <Field name="date" label="Submitted on (IST)" type="date" required={false} value={q.date} />
          )}
          <button className="btn outline" type="submit">
            Apply filters
          </button>
        </form>
      </details>
      {k === "attendance" &&
        can(a, k, "edit") &&
        (event ? (
          <>
            {event.d.published === "yes" && <a className="btn" href={base + "/scan?parent=" + event.id}>
              Check in students
            </a>}
            {exp && <a className="btn outline" href={base + "/teams?parent=" + event.id}>Registrations &amp; teams</a>}
            {a.role === "director" && event.d.ends <= local() && unissued && (
              <Form
                v={v}
                op={"admin:release:attendance:" + unissued.id + ":" + unissued.revision}
                button="Release all attendee certificates"
                danger
              />
            )}
          </>
        ) : (
          <p>Filter by event to check in students or release certificates.</p>
        ))}
      <p>{total} entries</p>
      {total > pageSize && (
        <div className="inline">
          {page > 1 && <a href={pageUrl(page - 1)}>Previous</a>}Page {page} of{" "}
          {Math.ceil(total / pageSize)}
          {page * pageSize < total && <a href={pageUrl(page + 1)}>Next</a>}
        </div>
      )}
      {!items.length ? (
        empty("No matching entries.")
      ) : exp || order ? (
        <Form
          v={v}
          op={"admin:" + (exp ? "export" : "order") + ":" + k}
          button={exp ? "Export CSV" : "Save order"}
        >
          {exp && (
            <>
              <small>Select rows or leave unchecked to export this filter.</small>
              {["q", "role", "status", "parent", "date"].map((x) => (
                <input key={x} name={x} type="hidden" value={q[x] || ""} />
              ))}
            </>
          )}
          {table}
        </Form>
      ) : (
        table
      )}
    </>
  );
}

export { editor };
