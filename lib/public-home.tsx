import { Arrow, type View, empty, image } from "./ui";
import { sql, rows, list, one, type Item } from "./db";
import { state, totals } from "./catalog";
import { ist, local } from "./core";
import { published } from "./public-shared";
export async function home(v: View) {
  const t = local();
  const [notices, event, faq, counts, past, talk] = await Promise.all([
    list("announcements"),
    one(
      sql`select * from records where kind='events' and ${published} and d->>'starts'>=${t} order by d->>'starts',pos limit 1`,
    ),
    v.lists?.faqs ?? list("faqs", published),
    rows<{ kind: string; n: string }>(
      sql`select kind,count(*) n from records where ${published} and (kind in ('startups','mentors') or kind='events' and d->>'ends'<=${t}) group by kind union all select 'participants',count(distinct a.owner) from records a join records e on a.parent=e.id where a.kind='attendance' and a.d->>'status'='Attended' and e.d->>'published'='yes' and e.d->>'ends'<=${t}`,
    ),
    rows(sql`select id,kind,d from records where kind='events' and ${published} and d->>'ends'<=${t}
      order by d->>'ends' desc, pos, id limit 2`),
    one(sql`select id,kind,d from records where kind='events' and ${published} and d->>'etalk'='yes'
      order by case when d->>'ends'>${t} then d->>'starts' end asc nulls last,
      d->>'ends' desc, id limit 1`),
  ]);
  // An explicit council value (including "0") wins over automatic attendance data.
  const impact = Object.entries(totals).map(([key, label]) => {
    const count = counts.find((c) => c.kind === key)?.n;
    return { key, label, value: v.site.impact[key] || (count !== "0" && count) };
  }).filter((metric) => metric.value);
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
      {impact.length > 0 && (
        <section className="wrap impact" aria-label="Impact">
          {impact.map(({ key, label, value }) => (
            <div key={key}>
              <strong>{value}</strong>
              {label}
            </div>
          ))}
        </section>
      )}
      <section className="wrap talk-feature" aria-labelledby="talk-title">
        <div>
          <div className="label">Speaker series</div>
          <h2 id="talk-title">E-Talks<span>.</span></h2>
          {talk ? (
            <a className="textlink" href={"/events/" + talk.d.slug}>
              {talk.d.title} · {talk.d.speaker} · {ist(talk.d.starts, { dateStyle: "medium" })} <Arrow />
            </a>
          ) : <p>How did you find your first customer? What did you get wrong? Share your story with KNIT students.</p>}
        </div>
        <a className="btn outline" href={talk ? "/e-talks" : "/e-talks#speak"}>{talk ? "Explore E-Talks" : "Become a speaker"} <Arrow /></a>
      </section>
      {past.length > 0 && (
        <section className="wrap home-archive">
          <h2>Past events<span>.</span></h2>
          <div>
            {past.map(({ id, d }) => (
              <a key={id} href={"/events/" + d.slug}>
                {d.thumb && <img loading="lazy" src={"/images/" + d.thumb} alt="" />}
                <div>
                  <small>{ist(d.starts, { dateStyle: "medium" }).replace(" IST", "")}</small>
                  <h3>{d.title} <Arrow /></h3>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}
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
    // One published alumnus needs a full introduction, without a one-item rail.
    const feature = group === "Professor in charge" || (alumni && members.length === 1);
    const roster = group === "Team" ? "council" : alumni && members.length > 1 ? "alumni" : undefined;
    return (
      <div className={feature ? "cards people-feature" : "cards"} data-roster={roster}>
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
                  {(alumni && d.photo ? (
                    <a href={"/images/" + d.photo}>
                      <img loading="lazy" src={"/images/" + d.photo} alt={d.name} />
                    </a>
                  ) : image(i, d.name)) || (
                    <div className="initial" aria-hidden="true">
                      {(words[0][0] + (words.length > 1 ? words.at(-1)![0] : "")).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <small>
                      {d.post}
                      {alumni && (roster ? " · Class of " : " · ") + d.graduation}
                    </small>
                    <h3>{d.name}</h3>
                    <p>{[d.department, d.branch, d.company].filter(Boolean).join(" · ")}</p>
                    <p>{d.bio}</p>
                    {d.linkedin && (
                      <a className="textlink" href={d.linkedin}>
                        {alumni && (
                          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="currentColor">
                            <circle cx="3" cy="3" r="2" />
                            <path d="M1 7h4v12H1zM8 7h3.7v1.6C13 6 19 5.5 19 12v7h-4v-6.5c0-3-3.2-3-3.2.2V19H8z" />
                          </svg>
                        )}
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
