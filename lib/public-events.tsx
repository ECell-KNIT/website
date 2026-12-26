import { RegistrationInputs } from "./registration-inputs";
import { publicReport } from "./event-report";
import { EventReportDetail, EventReportPreview } from "./public-event-report";
import { Arrow, type View, Form, Field, empty, image, when } from "./ui";
import { sql, rows, one, type Item } from "./db";
import { ist, local } from "./core";
import { published, studentPrompt } from "./public-shared";
export async function events(v: View, detail?: Item) {
  const t = local();
  const talks = v.path === "/e-talks";
  const all = detail
    ? [detail]
    : (v.lists?.events ??
      (await rows(
        sql`select * from records where kind='events' and ${published} order by d->>'starts',pos`,
      )));
  const items = talks ? all.filter((item) => item.d.etalk === "yes") : all;
  const mine = !detail && v.student ? await rows<{parent:string;kind:string}>(sql`
    select parent,kind from records where owner=${v.student.id} and kind in ('attendance','rosters')`) : [];
  const galleries =
    detail && detail.d.ends <= t
      ? await rows(
          sql`select * from records where kind='gallery' and parent=${detail.id} and ${published} order by pos, id`,
        )
      : [];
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
      href = "/events/" + d.slug,
      report = publicReport(d, t),
      joined = mine.find(row => row.parent === i.id),
      join = v.query.team === "join" || v.draft?.op.endsWith(":join");
    return (
      <article
        key={i.id}
        className={
          "event" + (detail ? " event-detail" : " event-card") + (d.thumb ? " with-poster" : "")
        }
      >
        <div className="event-lead">
          {d.thumb && (
            <a className="event-cover" href={"/images/" + d.photo}>
              <img
                loading={detail ? "eager" : "lazy"}
                src={"/images/" + d.thumb}
                alt={d.title + " poster"}
              />
            </a>
          )}
          <div className="event-copy">
            <div className="event-time">
              <time dateTime={d.starts + ":00+05:30"}>{when(d)}</time>
              {d.starts <= t && !finished && <small>In progress</small>}
            </div>
            {detail ? (
              <h1>
                {d.title}
                <span>.</span>
              </h1>
            ) : !finished ? <h3>{d.title}</h3> : (
              <h3>
                <a href={href}>
                  {d.title} <Arrow />
                </a>
              </h3>
            )}
            <div className="event-place">
              <svg
                width="15"
                height="17"
                viewBox="0 0 16 19"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <path d="M8 18C6 15 1 11 1 8a7 7 0 1 1 14 0c0 3-5 7-7 10Z" />
                <circle cx="8" cy="8" r="2.4" />
              </svg>
              {d.venue}
            </div>
            {d.etalk && (
              <div className="talk-speaker">
                {!talks && <a className="textlink" href="/e-talks">E-Talks <Arrow /></a>}
                <strong>{d.speaker}</strong>
                {d.speakerRole && <span>{d.speakerRole}</span>}
                {detail && d.speakerBio && <p>{d.speakerBio}</p>}
              </div>
            )}
            <p>{d.description}</p>
            {d.etalk && finished && d.recording && (
              <a className="textlink" href={d.recording}>Watch on YouTube <Arrow /></a>
            )}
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
            {!detail && !finished && (
              <div className="event-actions">
                {joined ? <a className="btn" href="/dashboard">{joined.kind === "rosters" ? "View my team" : "View registration"} <Arrow /></a>
                  : !closed && d.mode !== "None" && (d.mode === "External" ?
                    <a className="btn" href={d.link}>Register externally <Arrow /></a>
                    : d.teamSize ? <>
                      <a className="btn" href={href+"?team=create#registration"}>Create a team <Arrow /></a>
                      <a className="btn outline" href={href+"?team=join#registration"}>Join with a code</a>
                    </> : <a className="btn" href={href+"#registration"}>Register now <Arrow /></a>)}
                <a className="textlink" href={href}>Event details <Arrow /></a>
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
              <div id="registration">
              {registration ? (
                <p>{registration.d.status} · Manage your registration in Dashboard.</p>
              ) : (
                !closed &&
                ((!v.student ? <div className="registration-login">
                  <p>{d.teamSize ? (join ? "Sign in to enter your team code." : "Sign in to create your team.") : "Sign in with your student email to register."}</p>
                  <a className="btn" href="/signin">Student sign in <Arrow /></a>
                </div> : studentPrompt(v)) ||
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
                          Each member joins with a personal account. Seats are reserved only when your
                          team is complete. Confirmed teams cannot cancel online. Your teammates will see
                          your name.
                        </p>
                        <details open={!join}>
                          <summary>Create a team</summary>
                          <Form v={v} upload={!!d.registrationForm} op={"squad:" + i.id + ":create"} button="Create team">
                            <Field label="Team name" name="team" max={60} />
                            <RegistrationInputs event={d} />
                          </Form>
                        </details>
                        <details open={!!join}>
                          <summary>Join with an invite</summary>
                          <Form v={v} upload={!!d.registrationForm} op={"squad:" + i.id + ":join"} button="Join team">
                            <Field label="Team code" name="code" max={12} />
                            <RegistrationInputs event={d} member />
                          </Form>
                        </details>
                      </div>
                    )
                  ) : (
                    <Form v={v} upload={!!d.registrationForm} op={"register:" + i.id} button="Register">
                      <p>
                        {v.student?.name} · {v.student?.roll} · {d.capacity} seats. When full,
                        registrations join the waitlist.
                      </p>
                      <RegistrationInputs event={d} />
                    </Form>
                  ))))}
              </div>}
            {!detail && report && <EventReportPreview report={report} slug={d.slug} />}
            {finished && !galleries.length && d.recap && (
              <a className="textlink" href={d.recap}>
                Event recap <Arrow />
              </a>
            )}
          </div>
        </div>
        {detail && report && <EventReportDetail report={report} />}
        {galleries.length > 0 && (
          <section className="event-photos">
            <h2 className="event-gallery-title">
              Event gallery<span>.</span>
            </h2>
            <div className="event-gallery">
              {galleries.map((g) => (
                <figure key={g.id}>
                  {image(g, g.d.caption || d.title)}
                  {g.d.caption && <figcaption>{g.d.caption}</figcaption>}
                </figure>
              ))}
            </div>
          </section>
        )}
      </article>
    );
  }
  const upcoming = items.filter((i) => i.d.ends > t),
    past = items.filter((i) => i.d.ends <= t).reverse();
  return detail ? (
    <>
      <a className="textlink events-back" href="/events">
        ← Events
      </a>
      {card(detail)}
    </>
  ) : (
    <>
      <div className="events-mast">
        <div>
          <div className="label">E-Cell KNIT</div>
          <h1>
            {talks ? "E-Talks" : "Events"}<span>.</span>
          </h1>
        </div>
        {!talks && !upcoming.length && (
          <div className="events-idle">
            <h2>Upcoming events</h2>
            {empty("No events are scheduled right now.")}
          </div>
        )}
      </div>
      {talks && (
        <div className="talk-intro">
          <p>Conversations with founders, alumni and industry experts about building products,
            finding customers and learning from mistakes. Bring your questions.</p>
          <a className="btn outline" href="#speak">Become a speaker <Arrow /></a>
        </div>
      )}
      {talks && !upcoming.length && <p>The next session will be announced here.</p>}
      {!!upcoming.length && <h2 className="events-heading">{talks ? "Upcoming sessions" : "Upcoming events"}</h2>}
      {upcoming.map(card)}
      {(!talks || past.length > 0) && (
        <>
          <h2 className="events-heading">{talks ? "Past sessions" : "Past events"}</h2>
          {past.length ? past.map(card) : empty("The archive will open after the first event.")}
        </>
      )}
      {talks && (
        <section className="split talk-proposal" id="speak">
          <div>
            <h2>Become a speaker</h2>
            <p>What did you learn the hard way that you wish someone had explained in college?</p>
            <p>The council reviews proposals privately and may contact you by email.
              We’ll ask before publishing your profile.</p>
            <a className="textlink" href="/ideas/track">Track your proposal <Arrow /></a>
          </div>
          <Form v={v} op="speaker" className="panel" button="Send proposal">
            <small>* required</small>
            <Field name="speaker" label="Full name" max={120} />
            <Field name="email" label="Contact email" type="email" max={254} value={v.student?.email} />
            <Field name="organisation" label="Role and organisation (optional)" max={180} required={false} />
            <Field name="title" label="Talk topic" max={100} />
            <Field name="concept" label="What will students learn?" type="area" max={2500} />
          </Form>
        </section>
      )}
    </>
  );
}
