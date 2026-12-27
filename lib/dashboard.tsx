import { activeDevices } from "./student-sessions";
import { alumniMessage, isKnit } from "./identity";
import { notFound } from "next/navigation";
import { passDetails, renderEntryPass } from "./entry-pass";
import { one, list, sql, rows, type Item, type Data } from "./db";
import { ist, local, text } from "./core";
import { ticket } from "./manage";
import { connections } from "./student";
import { branches, years, checkInOpen, visible, state } from "./catalog";
import { type View, Field, Form, empty } from "./ui";
export function signin(v: View) {
  const verify = v.path === "/signin/code";
  return (
    <div className="narrow">
      <p>
        {verify
          ? "If eligible, you’ll receive a single-use code. Enter it within 15 minutes. Spaces, dashes and case do not matter."
          : "Use your student email to receive a sign-in code."}
      </p>
      <Form
        v={v}
        op={verify ? "redeem" : "magic"}
        className="panel"
        button={verify ? "Sign in" : "Send code"}
      >
        <Field name="email" label="Email" type="email" max={254} />
        {verify && (
          <>
            <Field name="code" label="Email code" max={64} />
            <label className="check-row">
              <input type="checkbox" name="remember" value="yes" autoComplete="off" />
              <span>Keep me signed in for 30 days on this private device</span>
            </label>
          </>
        )}
      </Form>
    </div>
  );
}
async function devices(v: View, sid: string) {
  const sessions = await activeDevices(v.student!.id, sid);
  return (
    <details id="devices" className="panel student-devices">
      <summary>Signed-in devices ({sessions.length})</summary>
      {sessions.map((device) => (
        <div key={device.device_id}>
          <div>
            <strong>{device.device_label}{device.current_device && " · This device"}</strong>
            <small>
              {device.remembered ? "Remembered" : "Temporary"} · Expires {ist(device.expires)}
            </small>
          </div>
          {!device.current_device && (
            <Form v={v} op={"revoke:" + device.device_id} button="Sign out this device" danger />
          )}
        </div>
      ))}
    </details>
  );
}

export async function dashboard(v: View, sid: string) {
  const u = v.student!;
  if (v.path === "/dashboard/pitch") {
    if (u.alumni) return <p>{alumniMessage}</p>;
    if (!u.name || !u.roll)
      return (
        <a className="btn" href="/dashboard/profile">
          Complete your profile
        </a>
      );
    const pitch = v.query.edit
      ? (
          await list(
            "pitches",
            sql`owner=${u.id} and id::text=${v.query.edit} and d->>'status' in ('Submitted','Changes requested')`,
          )
        )[0]
      : undefined;
    if (v.query.edit && !pitch) notFound();
    const d: Data = pitch?.d || {};
    return (
      <div className="split">
        <div>
          <div className="label">Private submission</div>
          <h2>Tell us what you’re building.</h2>
          <p>
            Only you and authorised council reviewers can see this submission. It will not appear in the
            startup directory.
          </p>
          <p>Reviewers can request revisions. Check your dashboard for feedback.</p>
          {d.note && <p className="notice">{d.note}</p>}
          <a className="textlink" href="/dashboard">
            My dashboard
          </a>
        </div>
        <Form
          v={v}
          className="panel"
          op={pitch ? "pitch:" + pitch.id + ":" + pitch.revision : "pitch"}
          button={pitch ? "Resubmit startup" : "Submit startup"}
        >
          <Field name="title" label="Startup name" max={100} value={d.title} />
          <Field
            name="stage"
            label="Stage"
            options={["Idea", "Prototype", "Pilot", "Revenue"]}
            value={d.stage}
          />
          <Field
            name="problem"
            label="What problem are you solving?"
            type="area"
            max={1500}
            value={d.problem}
          />
          <Field name="audience" label="Who experiences this problem?" max={300} value={d.audience} />
          <Field
            name="solution"
            label="How does your solution work?"
            type="area"
            max={1500}
            value={d.solution}
          />
          <Field
            name="team"
            label="Team and roles"
            max={500}
            value={d.team}
            placeholder="Solo founder or team roles"
          />
          <Field
            name="support"
            label="What support do you need?"
            max={600}
            type="area"
            value={d.support}
          />
          <Field
            name="deck"
            label="Pitch deck link (optional)"
            type="url"
            max={1000}
            required={false}
            value={d.deck}
            help="Use HTTPS. Grant reviewers view access only."
          />
          <Field
            name="referral"
            label="I allow the council to share this pitch and my contact details with IISF for review."
            type="checkbox"
            required={false}
            value={d.referral}
          />
        </Form>
      </div>
    );
  }
  if (v.path === "/dashboard/profile")
    return (
      <Form v={v} className="narrow panel" op="profile" button="Save profile">
        <p>{u.email}</p>
        <Field name="name" label="Name" max={100} value={u.name || ""} />
        {isKnit(u.email) ? (
          <p>
            {" "}
            {u.roll} · {u.program} · {u.branch} · {u.alumni ? "Alumni" : "Year " + u.year}
            <br />
            Your college email determines these details. Contact the council for a repeat-year
            correction.
          </p>
        ) : (
          <>
            <Field
              value={u.roll || ""}
              name="roll"
              label="Roll number"
              max={32}
              help={
                "For example, " +
                (process.env.ROLL_EXAMPLE || "25204") +
                ". Edit open applications separately to update their saved details."
              }
            />
            <Field name="branch" label="Branch" options={branches(v.site)} value={u.branch || ""} />
            <Field name="year" label="Current year" options={years} value={String(u.year || "")} />
          </>
        )}
      </Form>
    );
  if (!u.roll || !u.name)
    return (
      <>
        <a className="btn" href="/dashboard/profile">Complete your profile</a>
        <Form v={v} op="logout" button="Sign out" />
        {await devices(v, sid)}
      </>
    );
  const profile = (await list("profiles", sql`owner=${u.id}`))[0];
  if (u.alumni && ["/dashboard/finder", "/connect"].includes(v.path))
    return (
      <>
        {empty(alumniMessage)}
        {profile && v.path === "/dashboard/finder" && (
          <Form v={v} op="unlist" button="Delete listing and connections" danger />
        )}
      </>
    );
  if (v.path === "/dashboard/finder")
    return (
      <div className="narrow">
        {u.suspended ? (
          empty("Your listing is suspended. Contact the council for a review.")
        ) : (
          <Form className="panel" v={v} op="listing" button="Save listing">
            <p>
              Only signed-in students can browse profiles. Do not include contact details. Accepting a
              connection shares both email addresses.
            </p>
            {["skills", "interests", "looking", "pitch"].map((k, i) => (
              <Field
                name={k}
                key={k}
                label={["Skills", "Interests", "Looking for", "Short pitch"][i]}
                value={profile?.d[k]}
                type={i === 3 ? "area" : "text"}
                max={i === 3 ? 600 : 240}
              />
            ))}
            <Field
              name="published"
              label="Show my profile to students"
              type="checkbox"
              required={false}
              value={profile?.d.published}
            />
          </Form>
        )}
        {profile && <Form v={v} op="unlist" button="Delete listing and connections" danger />}
      </div>
    );
  if (v.path === "/connect") {
    if (u.suspended) return empty("Your listing is suspended.");
    const filter = text(100, 0)
      .parse(v.query.filter || "")
      .toLowerCase();
    const items = (await connections(u)).filter((i) =>
      Object.values(i.d).join(" ").toLowerCase().includes(filter),
    );
    const enabled = profile && visible(profile);
    return (
      <>
        <form method="get" className="inline">
          <Field name="filter" label="Skills or interests" required={false} value={filter} max={100} />
          <button className="btn" type="submit">
            Filter
          </button>
        </form>
        {!enabled && (
          <p>
            <a className="textlink" href="/dashboard/finder">
              Publish your profile to connect
            </a>
          </p>
        )}
        {items.map((i) => (
          <article key={i.id} className="panel directory">
            <small>
              {i.branch} · Year {i.year} · {i.d.skills} · {i.d.interests}
            </small>
            <h3>{i.name}</h3>
            <p>{i.d.pitch}</p>
            <p>Looking for · {i.d.looking}</p>
            <div className="inline">
              {enabled &&
                (i.contact ? (
                  <a href={"mailto:" + i.contact}>{i.contact}</a>
                ) : i.relation === "Pending" && i.fromid !== u.id ? (
                  <>
                    <Form v={v} op={"accept:" + i.owner} button="Accept and share email" />
                    <Form v={v} op={"decline:" + i.owner} button="Decline" />
                  </>
                ) : i.relation ? (
                  <small>{i.relation}</small>
                ) : (
                  <Form v={v} op={"connect:" + i.owner} button="Request connection" />
                ))}
              <Form v={v} op={"block:" + i.owner} button="Block" danger />
            </div>
            <details>
              <summary>Report profile</summary>
              <Form v={v} op={"report:" + i.owner} button="Submit report">
                <Field name="reason" label="What happened?" type="area" max={800} />
              </Form>
            </details>
          </article>
        ))}
        {!items.length && empty("No matching profiles.")}
      </>
    );
  }
  const waiting = await rows<{ id: string; parent: string; d: Data; event: Data; names: {id:string; name:string; role:string}[] }>(sql`
    select m.id,m.parent,m.d,e.d event,(select jsonb_agg(jsonb_build_object('id',r.id,'name',r.d->>'name','role',r.d->>'role') order by r.pos) from records r where r.kind='rosters' and r.parent=m.parent and r.d->>'code'=m.d->>'code') names
    from records m join records e on m.parent=e.id where m.kind='rosters' and m.owner=${u.id}`);
  const teams = await rows<{id:string; parent:string; name:string; role:string}>(sql`
    select r.id,m.parent,r.d->>'name' as name,r.d->>'role' as role from records m
    join records r on r.parent=m.parent and r.kind='attendance' and r.d->>'team'=m.d->>'team'
    where m.kind='attendance' and m.owner=${u.id} and m.d ? 'team' order by r.pos`);
  const mine = await rows<Item & { linked: Data }>(
    sql`select r.*,p.d linked from records r left join records p on p.id=r.parent where r.owner=${u.id} and r.kind in ('pitches','applications','ideas','attendance','requests') order by r.created desc`,
  );
  const group = async (k: string, title: string) => {
    const items = mine.filter((i) => i.kind === k);
    return (
      <section>
        <h2>{title}</h2>
        {items.length
          ? await Promise.all(
              items.map(async (i) => {
                const d = i.d,
                  p = i.linked;
                return (
                  <article className="panel" key={i.id}>
                    <small>{d.status}</small>
                    <h3>{d.title}</h3>
                    {k === "applications" && (
                      <>
                        <p>
                          {d.role} · {d.roll}
                        </p>
                        {state({ ...i, kind: "rounds", d: p }) === "Open" &&
                          d.status !== "Withdrawn" && (
                            <div className="inline">
                              {!u.alumni && <a href={"/recruitment?edit=" + i.id}>Edit application</a>}
                              <Form v={v} op={"withdraw:" + i.id} button="Withdraw" danger />
                            </div>
                          )}
                      </>
                    )}
                    {k === "attendance" && (
                      <>
                        <p>
                          {ist(p.starts)} · {p.venue}
                          {d.team && (
                            <>
                              <br />
                              Team · {d.team} · {d.role}
                            </>
                          )}
                        </p>
                        {d.team && <ul className="team-list">
                          {teams.filter(m => m.parent === i.parent).map((m) =>
                            <li key={m.id}>{m.name}<small>{m.role}</small></li>)}
                        </ul>}
                        {d.status !== "Attended" && (
                          <>
                            {d.status === "Confirmed" &&
                              p.published === "yes" &&
                              p.starts > local() &&
                              !checkInOpen(p) && (
                                <p>Your QR ticket will appear here two hours before the event starts.</p>
                              )}
                            {d.status === "Confirmed" && checkInOpen(p) && (
                              <img
                                className="ticket"
                                alt="Signed admission ticket"
                                src={"data:image/png;base64," + (await renderEntryPass(ticket(i), passDetails(p, d))).toString("base64")}
                              />
                            )}
                            {!d.team && p.starts > local() && (
                              <Form v={v} op={"cancel:" + i.id} button="Cancel registration" danger />
                            )}
                          </>
                        )}
                      </>
                    )}
                    {k === "pitches" && (
                      <>
                        <p>
                          {d.stage} · {ist(i.created)}
                        </p>
                        {d.note && <p className="notice">Council feedback · {d.note}</p>}
                        <details>
                          <summary>View submission</summary>
                          <p>Problem · {d.problem}</p>
                          <p>Audience · {d.audience}</p>
                          <p>Solution · {d.solution}</p>
                          <p>Team · {d.team}</p>
                          <p>Support · {d.support}</p>
                          <p>IISF referral permission · {d.referral || "No"}</p>
                          {d.deck && (
                            <a className="textlink" href={d.deck}>
                              Pitch deck
                            </a>
                          )}
                        </details>
                        <div className="inline">
                          {!u.alumni && ["Submitted", "Changes requested"].includes(d.status) && (
                            <a className="textlink" href={"/dashboard/pitch?edit=" + i.id}>
                              Edit submission
                            </a>
                          )}
                          {["Submitted", "Changes requested", "Under review", "Shortlisted"].includes(
                            d.status,
                          ) && (
                            <Form
                              v={v}
                              op={"pitch:" + i.id + ":" + i.revision + ":withdraw"}
                              danger
                              button="Withdraw"
                            />
                          )}
                        </div>
                      </>
                    )}
                    {k === "ideas" && (
                      <>
                        <p>{d.note}</p>
                        {p?.published === "yes" && <a href={"/events/" + p.slug}>{p.title}</a>}
                      </>
                    )}
                    {k === "requests" && (
                      <p>
                        {d.topic} · {ist(d.slot)}
                      </p>
                    )}
                  </article>
                );
              }),
            )
          : empty("Nothing here yet.")}
      </section>
    );
  };
  const certs = mine.filter((i) => i.kind === "attendance" && i.d.certificate);
  return (
    <div className="dashboard">
      <p>
        {u.name} · {u.roll} · {u.program && u.program + " · "}
        {u.branch} · {u.alumni ? "Alumni" : "Year " + u.year}
      </p>
      <div className="inline">
        <a href="/dashboard/profile">Edit profile</a>
        <a href="/privacy">Privacy requests</a>
        <a href="/dashboard/finder">
          Co-founder profile ·{" "}
          {u.alumni
            ? "Alumni"
            : u.suspended
              ? "Suspended"
              : profile && visible(profile)
                ? "Visible"
                : "Private"}
        </a>
      </div>
      <div className="inline account-actions">
        {!u.alumni && (
          <a className="btn" href="/dashboard/pitch">
            Submit a startup
          </a>
        )}
        <Form v={v} op="logout">
          <button type="submit" className="btn outline">Sign out</button>
        </Form>
      </div>
      {await devices(v, sid)}
      {await group("pitches", "My startups")}
      {await group("applications", "My applications")}
      {waiting.map((m) => (
        <article className="panel" key={m.id}>
          <div className="label">
            Pending team · {m.names.length}/{m.event.teamSize}
          </div>
          <h3>{m.d.team}</h3>
          <p>{m.event.title}</p>
          <ul className="team-list">{m.names.map(person =>
            <li key={person.id}>{person.name}<small>{person.role}</small></li>)}</ul>
          <a className="textlink" href="/dashboard">Refresh members</a>
          {(m.event.registerUntil || m.event.starts) > local() && m.event.published === "yes" ? (
            <p>
              Invite code · <strong className="notice">{m.d.code}</strong>
              <br />
              No seats reserved until everyone joins. Registration ends{" "}
              {ist(m.event.registerUntil || m.event.starts)}.
            </p>
          ) : (
            <p>Registration unavailable. No tickets issued.</p>
          )}
          <Form
            v={v}
            op={"squad:" + m.parent + ":leave"}
            button={m.d.role === "Captain" ? "Disband team" : "Leave team"}
            danger
          >
            <input type="hidden" name="membership" value={m.id} />
          </Form>
        </article>
      ))}
      {await group("attendance", "Registrations and tickets")}
      <h2>My certificates</h2>
      {certs.length
        ? certs.map((i) => (
            <p key={i.id}>
              <a href={"/download/" + i.id}>Download PDF · {i.d.title}</a>
            </p>
          ))
        : empty("Certificates will appear after attendance is confirmed and the council releases them.")}
      {await group("ideas", "Idea Notebook")}
      {await group("requests", "My mentor requests")}
    </div>
  );
}
export async function verification(code: string) {
  if (!/^[a-f0-9]{32}$/.test(code)) notFound();
  const cert = await one(
    sql`select * from records where kind='attendance' and d->>'certificate'=${code} and d->>'status'='Attended'`,
  );
  if (!cert) notFound();
  return (
    <div className="panel">
      <small>Verified · E-Cell KNIT</small>
      <h2>{cert.d.name}</h2>
      <p>
        Attended {cert.d.title} · {ist(cert.d.checked)}
      </p>
      <code>{code}</code>
    </div>
  );
}
