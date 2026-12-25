import { PublicEmpty } from "./public-empty";
import { notFound } from "next/navigation";
import { Arrow, type View, Form, Field } from "./ui";
import { sql, rows, one } from "./db";
import { state, questions, rolesOf, version } from "./catalog";
import { ist, local } from "./core";
import { studentPrompt } from "./public-shared";
export function ideas(v: View) {
  return (
    <div className="split">
      <div>
        <h2>What should we host next?</h2>
        <p>
          Sketch out an event for KNIT. Tell us who would come, what they’d do and what they’d take away.
        </p>
        <p>Only the council can read your submission. Leave an email if you’d like us to follow up.</p>
        <a className="textlink" href="/ideas/track">
          Track an idea <Arrow />
        </a>
      </div>
      <div className="form-wrap">
        <p className="required-key">* required</p>
        <Form className="paper" v={v} op="idea" button="Send idea">
          <div className="stamp">
            E-Cell KNIT &nbsp; / &nbsp; {ist(new Date(), { dateStyle: "medium" })}
          </div>
          <Field name="title" label="Event title" max={110} placeholder="Give your event a name" />
          <Field
            name="concept"
            label="Your idea"
            type="area"
            max={2500}
            placeholder="What happens at the event? Who’s it for?"
          />
          <Field
            name="email"
            label="Email (optional)"
            type="email"
            value={v.student?.email}
            placeholder="If you’d like a reply"
            max={254}
            required={false}
          />
        </Form>
      </div>
    </div>
  );
}
export async function recruitment(v: View) {
  const t = local();
  const rounds = await rows(
    sql`select * from records where kind='rounds' and d->>'state'<>'Draft' order by d->>'starts' desc`,
  );
  const current = rounds.find((i) => i.d.starts <= t) || rounds.at(-1);
  if (!current)
    return (
      <PublicEmpty page="recruitment">
        Recruitment is closed. The next council notice, application form and results will appear here.
      </PublicEmpty>
    );
  const next = rounds.filter((i) => i.d.starts > t && i !== current).at(-1),
    d = current.d,
    s = state(current);
  const u = v.student,
    prev = u
      ? await one(
          sql`select * from records where kind='applications' and owner=${u.id} and parent=${current.id}`,
        )
      : undefined;
  const answers = JSON.parse(prev?.d.answers || "{}");
  if (v.query.edit && prev?.id !== v.query.edit) notFound();
  return (
    <div className="split">
      <div>
        <small>Notice</small>
        <h2>{d.title}</h2>
        <p>{d.notice}</p>
        <p>
          Opens {ist(d.starts)}
          <br />
          Closes {ist(d.ends)}
        </p>
        {next && d.starts <= t && (
          <aside className="upcoming-round">
            <small>Next round</small>
            <h3>{next.d.title}</h3>
            <p>Opens {ist(next.d.starts)}</p>
            <p>{next.d.notice}</p>
          </aside>
        )}
      </div>
      <div className="panel">
        {s === "Results released" ? (
          <>
            <h2>Results</h2>
            <p>{d.results}</p>
            {d.link && (
              <a className="btn" href={d.link}>
                View results <Arrow />
              </a>
            )}
          </>
        ) : s === "Open" ? (
          studentPrompt(v) ||
          (prev && (!v.query.edit || prev.d.status === "Withdrawn") ? (
            <p>{prev.d.status} · See Dashboard for your application.</p>
          ) : (
            <>
              <h2>Application</h2>
              <Form
                v={v}
                op={"apply:" + current.id + ":" + (prev?.id || "new") + ":" + (prev?.revision || 0)}
                button={prev ? "Save application" : "Submit application"}
              >
                <input type="hidden" name="version" value={version(current)} />
                <p>
                  {u?.name} · {u?.email} · {u?.roll} · {u?.branch} · Year {u?.year}
                </p>
                <Field name="role" label="Preferred post" options={rolesOf(d)} value={prev?.d.role} />
                {questions(d).map((q, i) => (
                  <Field
                    key={q.prompt}
                    name={"q" + i}
                    label={q.prompt}
                    type={q.type === "Long text" ? "area" : "text"}
                    value={answers[q.prompt]}
                    options={q.type === "Single choice" ? q.choices : undefined}
                    max={q.max}
                    required={q.required}
                  />
                ))}
                <p>Only authorised reviewers can see your application. Submit once per round.</p>
              </Form>
            </>
          ))
        ) : s === "Scheduled" ? (
          "Applications open on " + ist(d.starts) + "."
        ) : (
          "Applications are closed. Results will be posted here."
        )}
      </div>
    </div>
  );
}
