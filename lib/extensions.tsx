import MarkdownIt from "markdown-it";
import { Arrow, type View, Field, Form, empty, image } from "./ui";
import { type Item, list, sql } from "./db";
import { published, studentPrompt } from "./public";
import { ist, local } from "./core";
const md = new MarkdownIt({ html: false, linkify: false, breaks: true });
md.disable(["image", "autolink"]);
md.validateLink = (link: string) => /^https?:\/\//i.test(link) || /^\/(?!\/)/.test(link);
export const markdown = (body: string) => md.render(body);
export async function directory(v: View, detail?: Item) {
  const k = v.path.split("/")[1];
  const items = detail ? [detail] : (v.lists?.[k] ?? (await list(k, published)));
  const members = k === "startups" ? (v.lists?.people ?? (await list("people", published))) : [];
  return (
    <>
      {k === "startups" && !detail && (
        <div className="pitch-banner">
          <div>
            <div className="label">Founder desk</div>
            <h2>Building something?</h2>
            <p>Share your idea privately with the council.</p>
          </div>
          <a className="btn" href="/dashboard/pitch">
            {v.student ? "Submit a startup" : "Sign in to submit"} <Arrow />
          </a>
        </div>
      )}
      {k === "mentors" && studentPrompt(v)}
      <div className={detail ? "" : "cards"}>
        {items.map((i) => {
          const d = i.d;
          return (
            <article key={i.id} className="panel directory">
              {image(i, d.name)}
              <small>{d.level || d.expertise || [d.stage, d.sector, d.founded].join(" · ")}</small>
              {!detail && (
                <h3>
                  {k === "startups" ? (
                    <a href={"/startups/" + d.slug}>
                      {d.name} <Arrow />
                    </a>
                  ) : (
                    d.name
                  )}
                </h3>
              )}
              <p>{d.tagline || d.bio}</p>
              {detail && (
                <>
                  <p>{d.description}</p>
                  <h3>Founders</h3>
                  <p>{d.founders}</p>
                  {members
                    .filter((m) => d.people.split(",").includes(m.id))
                    .map((m) => (
                      <p key={m.id}>
                        <a
                          className="textlink"
                          href={(m.d.group === "Alumni" ? "/alumni" : "/team") + "#person-" + m.id}
                        >
                          {m.d.name} <Arrow />
                        </a>
                      </p>
                    ))}
                </>
              )}
              {d.link && (
                <a className="textlink" href={d.link}>
                  Website <Arrow />
                </a>
              )}
              {d.linkedin && (
                <a className="textlink" href={d.linkedin}>
                  LinkedIn <Arrow />
                </a>
              )}
              {k === "mentors" && v.student?.roll && v.student.name && !v.student.alumni && (
                <details>
                  <summary>Request a session</summary>
                  <Form v={v} op={"request:" + i.id} button="Send request">
                    <Field name="topic" label="Topic" max={300} />
                    <Field name="slot" label="Preferred time (IST)" type="datetime-local" />
                  </Form>
                </details>
              )}
            </article>
          );
        })}
        {!items.length && empty("No profiles have been published yet.")}
      </div>
      {k === "mentors" && v.student && (
        <p className="consent">
          By requesting a session you agree to the{" "}
          <a className="textlink" href="/privacy">
            privacy notice
          </a>
          .
        </p>
      )}
    </>
  );
}
export async function resources(v: View) {
  const cats = v.lists?.categories ?? (await list("categories", published));
  const items = v.lists?.resources ?? (await list("resources", published));
  const groups = cats
    .map((c) => ({ c, children: items.filter((i) => i.parent === c.id) }))
    .filter((g) => g.children.length);
  return groups.length
    ? groups.map(({ c, children }) => (
        <section key={c.id}>
          <h2>{c.d.name}</h2>
          {children.map(({ id, d }) => (
            <article className="entry" key={id}>
              <div>
                <small>
                  {d.type}
                  {d.deadline &&
                    " · " + (d.deadline <= local() ? "Closed" : "Deadline") + " · " + ist(d.deadline)}
                </small>
                <h3>{d.title}</h3>
              </div>
              {d.link && (
                <a href={d.link}>
                  Open resource <Arrow />
                </a>
              )}
              {d.pdf && <a href={"/images/" + d.pdf}>Download PDF</a>}
            </article>
          ))}
        </section>
      ))
    : empty("No resources have been published yet.");
}
export async function blog(v: View, detail?: Item) {
  if (detail) {
    const d = detail.d;
    return (
      <article className="story">
        <small>
          {d.author} · {ist(d.starts)} · {d.tags}
        </small>
        {d.photo && <img className="cover" src={"/images/" + d.photo} alt={d.title} />}
        <div dangerouslySetInnerHTML={{ __html: markdown(d.body) }} />
      </article>
    );
  }
  const posts = (
    v.lists?.posts?.slice() ?? (await list("posts", sql`${published} and d->>'starts'<=${local()}`))
  )
    .reverse()
    .sort((a, b) => b.d.starts.localeCompare(a.d.starts));
  return (
    <>
      <div className="cards">
        {posts.map((i) => (
          <article className="panel directory" key={i.id}>
            {image(i, i.d.title)}
            <small>
              {i.d.author} · {ist(i.d.starts)}
            </small>
            <h3>
              <a href={"/blog/" + i.d.slug}>
                {i.d.title} <Arrow />
              </a>
            </h3>
            <p>{i.d.tags}</p>
          </article>
        ))}
        {!posts.length && empty("No stories have been published yet.")}
      </div>
      <a className="textlink" href="/rss.xml">
        RSS feed <Arrow />
      </a>
      <h2>Newsletter</h2>
      <Form v={v} className="narrow" op="subscribe" button="Subscribe" consent>
        <Field
          label="Email"
          name="email"
          type="email"
          max={254}
          help="Confirm by email. Unsubscribe from any issue."
        />
      </Form>
    </>
  );
}
