import { Analytics } from "./analytics";
import { currentStudent } from "./identity";
import { one, type Student } from "./db";
import { notFound } from "next/navigation";
import { can } from "./auth";
import {
  ordered,
  inbox,
  isSetting,
  photos,
  catalog,
  controller,
  branches,
  questions,
  rolesOf,
  state,
  labelOf,
  type Question,
} from "./catalog";
import { get, sql, list, rows, type Item } from "./db";
import { Field, Form, type View, empty, image } from "./ui";
import { filtered, galleryBadge } from "./manage";
import { id, ist, local, sections } from "./core";
function Buttons() {
  return (
    <div className="moves">
      <button type="button" data-move="-1" aria-label="Move up">
        ↑
      </button>
      <button type="button" data-move="1" aria-label="Move down">
        ↓
      </button>
    </div>
  );
}
function Repeat({ type, values }: { type: "role" | "question"; values: (string | Question)[] }) {
  function row(value?: string | Question) {
    const q = typeof value === "object" ? value : undefined;
    return (
      <fieldset draggable data-row="" key={q?.prompt || String(value)}>
        <legend>{type === "role" ? "Post" : "Question"}</legend>
        {type === "role" ? (
          <Field name="roleName" label="Post name" value={String(value || "")} />
        ) : (
          <>
            <Field name="prompt" label="Question" value={q?.prompt} />
            <Field
              name="answerType"
              label="Answer type"
              options={["Short text", "Long text", "Single choice"]}
              value={q?.type || "Long text"}
            />
            <Field
              name="need"
              label="Response"
              options={["Required", "Optional"]}
              value={q?.required === false ? "Optional" : "Required"}
            />
            <Field
              name="max"
              label="Character limit (1–1500)"
              value={String(q?.max || 1500)}
              type="number"
            />
            <Field
              name="choices"
              label="Choices, separated by commas"
              value={q?.choices.join(", ")}
              required={false}
              max={5000}
            />
          </>
        )}
        <Buttons />
        <button type="button" data-remove="">
          Remove {type}
        </button>
      </fieldset>
    );
  }
  return (
    <section data-repeat="">
      <div data-sort="">{values.map(row)}</div>
      <fieldset hidden disabled data-template="">
        {row()}
      </fieldset>
      <button type="button" disabled data-add="">
        Add {type}
      </button>
    </section>
  );
}
function facts(item: Item, editing: boolean) {
  const data = { ...item.d };
  if (editing) {
    delete data.note;
    delete data.internal;
    delete data.status;
    delete data.slot;
  }
  for (const k of [
    "tracking",
    "answers",
    "ticket",
    "thumb",
    "photo",
    "pdf",
    "roles",
    "questions",
    "people",
  ])
    delete data[k];
  return (
    <dl>
      {Object.entries({
        ...data,
        ...(JSON.parse(item.d.answers || "{}") as Record<string, string>),
      }).map(([k, s]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{["slot", "checked"].includes(k) ? ist(s) : s}</dd>
        </div>
      ))}
      <dt>Received</dt>
      <dd>{ist(item.created)}</dd>
    </dl>
  );
}
function Upload({ gallery = false, pdf = false }) {
  return (
    <label>
      {gallery ? "Add gallery photo" : pdf ? "Resource PDF" : "Image"}
      <input
        name={gallery ? "gallery" : "asset"}
        type="file"
        accept={pdf ? "application/pdf" : "image/jpeg,image/png,image/webp"}
      />
      <small>Up to 5 MB{!pdf && " · JPEG, PNG or WebP · 16 megapixels"}</small>
    </label>
  );
}
const box = (name: string, label: string, value?: string) => (
  <Field name={name} label={label} type="checkbox" value={value} required={false} />
);
export async function editor(v: View, k: string, item?: Item) {
  const a = v.admin!,
    d = item?.d || v.site[k] || {},
    edit =
      can(a, k, item || isSetting(k) ? "edit" : "create") &&
      d.status !== "Withdrawn" &&
      k !== "attendance";
  const suffix = k + ":" + (item ? item.id + ":" + item.revision : "new");
  const retry = v.draft?.op === "admin:save:" + suffix ? v.draft.fields : undefined;
  const action = (name: string, button: string, danger = false) => (
    <Form v={v} op={"admin:" + name + ":" + suffix} button={button} danger={danger} />
  );
  const fields = await Promise.all(
    (catalog[k] || []).map(async ([name, label, spec = "text", max, help, condition]) => {
      const type = typeof spec === "string" ? spec.replace("?", "") : "select";
      let options: string[] | Record<string, string> | undefined = Array.isArray(spec)
        ? spec
        : type === "branch"
          ? branches(v.site)
          : undefined;
      if (["categories", "events", "people"].includes(type)) {
        const choices = await list(
          type,
          type === "events" || !can(a, type) ? sql`d->>'published'='yes'` : sql`true`,
        );
        if (type === "people")
          return (
            <fieldset key={name}>
              <legend>{label}</legend>
              {choices.map((c) => (
                <div key={c.id}>
                  {box("person" + c.id, c.d.name, d.people?.includes(c.id) ? "yes" : "")}
                </div>
              ))}
            </fieldset>
          );
        options = Object.fromEntries(choices.map((c) => [c.id, labelOf(c)]));
      }
      return (
        <div key={name} data-condition={condition}>
          <Field
            name={name}
            value={["event", "category"].includes(name) ? item?.parent || "" : d[name]}
            label={label}
            type={["slug", "positive", "integer", "year"].includes(type) ? "text" : type}
            max={max ?? (type === "url" ? 2048 : 180)}
            required={type !== "checkbox" && !(typeof spec === "string" && spec.endsWith("?"))}
            options={options}
            help={help}
          />
        </div>
      );
    }),
  );
  const gallery = k === "events" && item ? await list("gallery", sql`parent=${item.id}`) : [];
  const transition: Record<string, string> = {
    Draft: d.starts > local() ? "Schedule" : "Open round",
    Scheduled: "Return to draft",
    Open: "Close now",
    Closed: "Release results",
  };
  return (
    <>
      <h2>{item && !isSetting(k) ? labelOf(item) : isSetting(k) ? "Settings" : "New entry"}</h2>
      {item && !isSetting(k) && <p className="notice">{state(item)}</p>}
      {item && (inbox.includes(k) || !edit) && facts(item, edit)}
      {edit && (
        <Form
          v={v}
          className="panel editor"
          upload={photos.includes(k) || k === "resources"}
          op={"admin:save:" + suffix}
          button={k === "rounds" && !item ? "Save draft" : "Save changes"}
        >
          <small>* required</small>
          <section data-controller={controller(k)}>{fields}</section>
          {k === "rounds" && (
            <>
              <h3>Posts</h3>
              <Repeat type="role" values={retry?.getAll("roleName") ?? (item ? rolesOf(d) : [""])} />
              <h3>Questions</h3>
              <Repeat
                type="question"
                values={
                  retry
                    ? retry.getAll("prompt").map((prompt, i) => ({
                        prompt,
                        type: retry.getAll("answerType")[i] as Question["type"],
                        required: retry.getAll("need")[i] === "Required",
                        max: Number(retry.getAll("max")[i]),
                        choices: [retry.getAll("choices")[i] || ""],
                      }))
                    : questions(d)
                }
              />
            </>
          )}
          {(photos.includes(k) || k === "resources") && (
            <fieldset>
              {item && image(item, "Current image")}
              {d.pdf && <a href={"/images/" + d.pdf}>Current PDF</a>}
              {(d.photo || d.pdf) && box("clear", "Remove current file")}
              <Upload pdf={k === "resources"} />
            </fieldset>
          )}
          {k === "events" && (
            <>
              <h3>Gallery</h3>
              {gallery.map((g) => (
                <fieldset key={g.id}>
                  {image(g, "Gallery preview")}
                  <small>{galleryBadge(item!, g)}</small>
                  <Field
                    name={"caption" + g.id}
                    label="Caption"
                    max={240}
                    required={false}
                    value={g.d.caption}
                  />
                  {box("show" + g.id, "Publish photo", g.d.published)}
                  {can(a, k, "delete") && box("remove" + g.id, "Delete photo")}
                </fieldset>
              ))}
              <fieldset>
                <Upload gallery />
                <Field name="caption" label="New caption" required={false} max={240} />
                {box("show", "Publish after event")}
              </fieldset>
            </>
          )}
        </Form>
      )}
      <div className="actions">
        {item &&
          k === "attendance" &&
          can(a, k, "edit") &&
          d.status === "Attended" &&
          !d.certificate &&
          action("undo", "Undo check-in", true)}
        {item &&
          edit &&
          k === "rounds" &&
          transition[state(item)] &&
          action("transition", transition[state(item)], true)}
        {item &&
          edit &&
          k === "posts" &&
          can(a, k, "export") &&
          (d.sent ? (
            <p>Newsletter queued {ist(d.sent)}</p>
          ) : (
            state(item) === "Published" && action("send", "Send to subscribers", true)
          ))}
        {item &&
          !isSetting(k) &&
          can(a, k, "delete") &&
          !["attendance", "reports"].includes(k) &&
          action("delete", "Delete entry", true)}
      </div>
    </>
  );
}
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
  if (key) {
    const item = id.safeParse(key).success ? await get(k, key) : undefined;
    if (!item) notFound();
    return editor(v, k, item);
  }
  const all = await list(k);
  const items = await filtered(k, q, all);
  if (!ordered.includes(k)) items.reverse();
  const statuses = [...new Set(all.map((i) => state(i)))];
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
        (p) => k !== "attendance" || (p.d.mode === "Internal" && p.d.published === "yes"),
      )
    : [];
  const exp = can(a, k, "export") && ["applications", "attendance", "ideas"].includes(k);
  const order =
    ordered.includes(k) && can(a, k, "edit") && items.length > 1 && items.length === all.length;
  const unissued = items.find((i) => i.d.status === "Attended" && !i.d.certificate);
  const event = parents.find((p) => p.id === q.parent);
  const counts =
    k === "rounds" && can(a, "applications")
      ? await rows<{ parent: string; total: number }>(
          sql`select parent,count(*)::int total from records where kind='applications' group by parent`,
        )
      : [];
  const pageSize = order ? items.length : 60;
  const page = Math.min(
    Math.max(1, Number.parseInt(q.page, 10) || 1),
    Math.max(1, Math.ceil(items.length / pageSize)),
  );
  const pageUrl = (n: number) => base + "?" + new URLSearchParams({ ...q, page: String(n) });
  const table = (
    <div data-sort={order ? "" : undefined}>
      {items.slice((page - 1) * pageSize, page * pageSize).map((i) => (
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
      {create && (
        <a className="btn" href={base + "/new"}>
          Add entry
        </a>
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
            <Field
              name="role"
              label="Post"
              options={[...new Set(all.map((i) => i.d.role))]}
              value={q.role}
              required={false}
            />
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
            <a className="btn" href={base + "/scan?parent=" + event.id}>
              Check in students
            </a>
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
      <p>{items.length} entries</p>
      {items.length > pageSize && (
        <div className="inline">
          {page > 1 && <a href={pageUrl(page - 1)}>Previous</a>}Page {page} of{" "}
          {Math.ceil(items.length / pageSize)}
          {page * pageSize < items.length && <a href={pageUrl(page + 1)}>Next</a>}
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
