import { alumniMessage } from "./identity";
import { notFound } from "next/navigation";
import { Arrow, type View, Form, Field, empty, image, when } from "./ui";
import { sql, rows, list, one, type Data, type Item } from "./db";
import { state, totals, questions, rolesOf, version } from "./catalog";
import { ist, local } from "./core";
export const published = sql`d->>'published'='yes'`;
export const names: Data = {
  "/": "Entrepreneurship Cell",
  "/events": "Events",
  "/team": "Team",
  "/alumni": "Alumni",
  "/ideas": "Idea Notebook",
  "/recruitment": "Recruitment",
  "/privacy": "Privacy notice",
  "/startups": "Startups",
  "/mentors": "Mentors and speakers",
  "/resources": "Resources",
  "/blog": "Founder stories",
  "/sponsors": "Sponsors and partners",
};
export const blurbs: Data = {
  "/events":
    "Explore upcoming E-Cell KNIT events, find registration links and revisit past sessions in Sultanpur.",
  "/team": "Meet E-Cell KNIT’s professor in charge and the student council, with each member’s role.",
  "/alumni":
    "Meet former members of the Entrepreneurship Cell at KNIT Sultanpur and learn about their work.",
  "/ideas":
    "Suggest an entrepreneurship event for KNIT students through the council’s private Idea Notebook.",
  "/recruitment":
    "Read the latest E-Cell KNIT council recruitment notice, apply for open posts and check results.",
  "/privacy":
    "Learn how E-Cell KNIT handles submissions, how long records are kept and how to request deletion.",
};
export function Header({ v }: { v: View }) {
  const link = (p: string, t: string, cls = "") => (
    <a key={p} className={cls} aria-current={p === v.path ? "page" : undefined} href={p}>
      {t}
      {cls === "btn" && <Arrow />}
    </a>
  );
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header>
        <div className="wrap bar">
          <a href="/" className="brand">
            <img src="/knit.webp" width="50" height="50" alt="" />
            E-Cell <span>KNIT</span>
          </a>
          {!v.path.startsWith("/admin") && (
            <>
              <button className="menu" type="button" aria-expanded="false" aria-controls="nav">
                Menu
              </button>
              <nav id="nav" aria-label="Main">
                {["/events", "/team", "/alumni", "/ideas"].map((p) => link(p, names[p]))}
                <details className="more">
                  <summary>More</summary>
                  <div>
                    {["/startups", "/mentors", "/resources", "/blog", "/sponsors"].map((p) =>
                      link(p, names[p]),
                    )}
                    {v.student && link("/connect", "Co-founder finder")}
                  </div>
                </details>
                {v.student ? link("/dashboard", "Dashboard") : link("/signin", "Sign in")}
                {link("/recruitment", "Join the council", "btn")}
              </nav>
            </>
          )}
        </div>
      </header>
    </>
  );
}
export function Footer({ v }: { v: View }) {
  const d = v.site.contact;

  return (
    <footer className="ec-footer">
      <div className="wrap">
        <div className="ec-grid">
          <div>
            <div className="brand">
              <img src="/knit.webp" alt="" width="44" height="44" />
              E-Cell <span>KNIT</span>
            </div>

            <div className="ec-address">
              Entrepreneurship Cell
              <br />
              Kamla Nehru Institute of Technology
              <br />
              Sultanpur, Uttar Pradesh
            </div>
          </div>

          <div>
            <strong>Community</strong>
            <a href="/events">Events</a>
            <a href="/team">Team</a>
            <a href="/alumni">Alumni</a>
            <a href="/recruitment">Join the council</a>
          </div>

          <div>
            <strong>For founders</strong>
            <a href="/startups">Startups</a>
            <a href="/mentors">Find a mentor</a>
            <a href="/resources">Resources</a>
            <a href="/blog">Founder stories</a>
          </div>

          <div>
            <strong>Connect</strong>

            {d.email && <a href={"mailto:" + d.email}>{d.email}</a>}

            {["Instagram", "LinkedIn", "YouTube"].map((name) => {
              const url = d[name.toLowerCase()];

              return url ? (
                <a key={name} href={url}>
                  {name} <Arrow />
                </a>
              ) : null;
            })}

            <a href="/sponsors">Partners</a>

            <a href="https://www.knit.ac.in/">
              KNIT website <Arrow />
            </a>
          </div>
        </div>

        <div className="ec-base">
          <div>© {local().slice(0, 4)} E-Cell KNIT</div>
          <a href="/privacy">Privacy notice</a>
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
export async function home(v: View) {
  const t = local();
  const [notices, event, faq, counts] = await Promise.all([
    list("announcements"),
    one(
      sql`select * from records where kind='events' and ${published} and d->>'starts'>=${t} order by d->>'starts',pos limit 1`,
    ),
    v.lists?.faqs ?? list("faqs", published),
    rows<{ kind: string; n: string }>(
      sql`select kind,count(*) n from records where ${published} and (kind in ('startups','mentors') or kind='events' and d->>'ends'<=${t}) group by kind union all select 'participants',count(distinct a.owner) from records a join records e on a.parent=e.id where a.kind='attendance' and a.d->>'status'='Attended' and e.d->>'published'='yes' and e.d->>'ends'<=${t}`,
    ),
  ]);
  return (
    <>
      {notices
        .filter((n) => state(n) === "Live")
        .sort((a, b) => b.d.starts.localeCompare(a.d.starts) || Number(b.pos) - Number(a.pos))
        .map((n) => (
          <aside className="announcement" key={n.id}>
            <div className="wrap">
              {n.d.text} {n.d.link && <a href={n.d.link}>Details</a>}
            </div>
          </aside>
        ))}
      <section className="hero">
        <div className="wrap stage">
          <div className="copy">
            <div className="label">Entrepreneurship Cell</div>
            <h1>
              E-Cell <span>KNIT</span>
            </h1>
            <p>{v.site.homepage.intro}</p>
            <div className="actions">
              <a className="btn" href="/events">
                Explore events <Arrow />
              </a>
              <a className="btn outline" href="#founders">
                For founders ↓
              </a>
            </div>
          </div>
          <div className="art">
            <canvas aria-label="Decorative light bulb" />
            <button type="button" className="motion" aria-label="Pause animation" />
          </div>
          <a className="scroll" href="#about">
            <b>↓</b> Scroll to explore
          </a>
        </div>
      </section>
      {event && (
        <a className="wrap next-event" href={"/events/" + event.d.slug}>
          <span className="label">Next event</span>
          <strong>{event.d.title}</strong>
          <time dateTime={event.d.starts + "+05:30"}>{ist(event.d.starts)}</time>
        </a>
      )}
      <section className="wrap launch" id="founders" aria-labelledby="launch-title">
        <div className="label">For founders</div>
        <h2 id="launch-title">
          What do you need<span>?</span>
        </h2>
        <div className="launch-grid">
          {[
            [
              "/mentors",
              "Find a mentor",
              "Discuss your idea and request a session with a mentor.",
              "M3 4h18v12H9l-6 5z M7 8h10M7 12h6",
            ],
            [
              "/connect",
              "Find a co-founder",
              v.student
                ? "Browse student profiles and request a connection."
                : "Sign in to meet KNIT students looking for teammates.",
              "M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 21v-2a6 5 0 0 1 12 0v2 M19 8v8m-4-4h8",
            ],
            [
              "/resources",
              "Explore resources",
              "Browse guides, funding schemes and application deadlines.",
              "M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3z M12 6v15",
            ],
            [
              "/startups",
              "Discover startups",
              "See what KNIT founders are building and meet the teams.",
              "M4 20V10h5v10M9 20V4h7v16M16 12h4v8M2 20h20",
            ],
          ].map(([href, title, description, icon]) => (
            <a key={href} href={href} className="launch-card">
              <div>
                <svg
                  width="30"
                  height="30"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={icon} />
                </svg>
                <Arrow />
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
            </a>
          ))}
        </div>
      </section>
      <section className="wrap about" id="about">
        <div>
          <div className="label">About us</div>
          <h2>
            Inside E-Cell<span>.</span>
          </h2>
        </div>
        <div>
          <p>{v.site.homepage.about}</p>
        </div>
      </section>
      <section className="wrap impact" aria-label="Impact">
        {Object.entries(totals).map(([k, label]) => (
          <div key={k}>
            <strong>{v.site.impact[k] || counts.find((c) => c.kind === k)?.n || 0}</strong>
            {label}
          </div>
        ))}
      </section>
      {faq.length > 0 && (
        <section className="wrap questions">
          <div className="label">Questions</div>
          {faq.map((i) => (
            <details key={i.id}>
              <summary>{i.d.question}</summary>
              <p>{i.d.answer}</p>
            </details>
          ))}
        </section>
      )}
    </>
  );
}
export async function people(alumni: boolean, publishedPeople?: Item[]) {
  const all = publishedPeople ?? (await list("people", published));
  function cards(group: string, msg: string) {
    const members = all.filter((i) => i.d.group === group);
    return (
      <div className="cards">
        {members.length
          ? members.map((i) => {
              const d = i.d,
                words = d.name.replace(/^\[DEMO\]\s*/, "").split(/\s+/);
              return (
                <article
                  id={"person-" + i.id}
                  key={i.id}
                  className={"profile" + (d.photo ? "" : " compact")}
                >
                  {image(i, d.name) || (
                    <div className="initial" aria-hidden="true">
                      {(words[0][0] + (words.length > 1 ? words.at(-1)![0] : "")).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <small>
                      {d.post}
                      {alumni && " · " + d.graduation}
                    </small>
                    <h3>{d.name}</h3>
                    <p>{[d.department, d.branch, d.company].filter(Boolean).join(" · ")}</p>
                    <p>{d.bio}</p>
                    {d.linkedin && (
                      <a className="textlink" href={d.linkedin}>
                        LinkedIn <Arrow />
                      </a>
                    )}
                  </div>
                </article>
              );
            })
          : empty(msg)}
      </div>
    );
  }
  return alumni ? (
    <>
      <p>Meet the people who shaped E-Cell during their time at KNIT.</p>
      {cards("Alumni", "No alumni profiles have been published yet.")}
    </>
  ) : (
    <>
      <h2>Professor in charge</h2>
      {cards("Professor in charge", "The faculty profile will appear here once announced.")}
      <h2>Student council</h2>
      {cards("Team", "The council roster hasn’t been announced yet.")}
    </>
  );
}
export function studentPrompt(v: View) {
  if (!v.student) return <p>Use Sign in in the main menu to continue with your student account.</p>;
  if (v.student.alumni) return <p>{alumniMessage}</p>;
  if (!v.student.roll || !v.student.name)
    return (
      <a className="textlink" href="/dashboard/profile">
        Complete your profile
      </a>
    );
  return null;
}
export async function events(v: View, detail?: Item) {
  const t = local();
  const items = detail
    ? [detail]
    : (v.lists?.events ??
      (await rows(
        sql`select * from records where kind='events' and ${published} order by d->>'starts',pos`,
      )));
  const galleries = await list("gallery", published);
  const registration =
    detail && v.student
      ? await one(
          sql`select * from records where kind='attendance' and parent=${detail.id} and owner=${v.student.id}`,
        )
      : undefined;
  const pending =
    detail?.d.teamSize &&
    v.student &&
    (await one(
      sql`select id from records where kind='rosters' and owner=${v.student.id} and parent=${detail.id}`,
    ));
  const seats = detail?.d.teamSize
    ? (
        await one<{ n: number }>(
          sql`select count(*)::int n from records where kind='attendance' and parent=${detail.id}`,
        )
      )?.n || 0
    : 0;
  function card(i: Item) {
    const d = i.d,
      finished = d.ends <= t,
      closed = finished || (d.registerUntil || d.starts) <= t,
      gallery = finished ? galleries.filter((g) => g.parent === i.id) : [];
    return (
      <article key={i.id} className={"event" + (d.thumb ? " with-poster" : "")}>
        <div className="date">
          {d.starts.slice(8, 10)}
          <small>{ist(d.starts, { month: "short", year: "numeric" }).replace(" IST", "")}</small>
        </div>
        <div>
          {d.starts <= t && !finished && <small>In progress</small>}
          {!detail && (
            <h3>
              <a href={"/events/" + d.slug}>
                {d.title} <Arrow />
              </a>
            </h3>
          )}
          <small>
            {when(d)} · {d.venue}
          </small>
          <p>{d.description}</p>
          {d.teamSize && (
            <p className="notice">
              Teams of {d.teamSize}
              {detail && !finished
                ? " · " +
                  Math.floor((Number(d.capacity) - seats) / Number(d.teamSize)) +
                  " team slots left"
                : ""}
            </p>
          )}
          {!finished && d.mode !== "None" && (
            <div className={closed ? "reg-state closed" : "reg-state"}>
              {closed ? "Registration closed" : "Register by " + ist(d.registerUntil || d.starts)}
            </div>
          )}
          {detail && !closed && d.mode === "External" && (
            <div>
              <a className="btn" href={d.link}>
                Register <Arrow />
              </a>
            </div>
          )}
          {detail &&
            !finished &&
            d.mode === "Internal" &&
            (registration ? (
              <p>{registration.d.status} · Manage your registration in Dashboard.</p>
            ) : (
              !closed &&
              (studentPrompt(v) ||
                (d.teamSize ? (
                  pending ? (
                    <a href="/dashboard" className="textlink">
                      View your pending team
                    </a>
                  ) : seats + Number(d.teamSize) > Number(d.capacity) ? (
                    <p>All team slots are filled.</p>
                  ) : (
                    <div className="team-options">
                      <p>
                        Each member joins with a personal account. Seats are reserved only when your team
                        is complete. Confirmed teams cannot cancel online. Your teammates will see your
                        name.
                      </p>
                      <details open>
                        <summary>Create a team</summary>
                        <Form v={v} op={"squad:" + i.id + ":create"} button="Create team" consent>
                          <Field label="Team name" name="team" max={60} />
                        </Form>
                      </details>
                      <details>
                        <summary>Join with an invite</summary>
                        <Form v={v} op={"squad:" + i.id + ":join"} button="Join team" consent>
                          <Field label="Team code" name="code" max={12} />
                        </Form>
                      </details>
                    </div>
                  )
                ) : (
                  <Form v={v} op={"register:" + i.id} button="Register" consent>
                    <p>
                      {v.student?.name} · {v.student?.roll} · {d.capacity} seats. When full,
                      registrations join the waitlist.
                    </p>
                  </Form>
                )))
            ))}
          {finished && !gallery.length && d.recap && (
            <a className="textlink" href={d.recap}>
              Event recap <Arrow />
            </a>
          )}
        </div>
        {image(i, d.title + " poster")}
        {gallery.length > 0 && (
          <div className="event-gallery">
            {gallery.map((g) => (
              <figure key={g.id}>
                {image(g, g.d.caption || d.title)}
                {g.d.caption && <figcaption>{g.d.caption}</figcaption>}
              </figure>
            ))}
          </div>
        )}
      </article>
    );
  }
  const upcoming = items.filter((i) => i.d.ends > t),
    past = items.filter((i) => i.d.ends <= t).reverse();
  return detail ? (
    card(detail)
  ) : (
    <>
      <h2>Upcoming events</h2>
      {upcoming.length ? upcoming.map(card) : empty("No events are scheduled right now.")}
      <h2>Past events</h2>
      {past.length ? past.map(card) : empty("The archive will open after the first event.")}
    </>
  );
}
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
        <Form className="paper" v={v} op="idea" button="Send idea" consent>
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
    return empty(
      "Recruitment is closed. The next council notice, application form and results will appear here.",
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
                consent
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
