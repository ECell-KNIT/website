import { can } from "./auth";
import { CertificatePlacement } from "./certificate-placement";
import { certificateLayout } from "./certificate-layout";
import { eventRegistrations, issuedCount, registrationCounts, registrationData, registrationGroups } from "./event-registrations";
import type { Item } from "./db";
import { Field, Form, type View, empty } from "./ui";
import { ist } from "./core";

export async function EventOperations({ v, event }: { v: View; event: Item }) {
  const a = v.admin!;
  const director = a.role === "director";
  const manageRegistrations = event.d.mode === "Internal" && can(a, "attendance", "export");
  const editCertificate = event.d.mode === "Internal" && director && can(a, "events", "edit");
  const deleteEvent = director && can(a, "events", "delete");
  const issued = editCertificate ? await issuedCount(event.id) : 0;
  const layout = certificateLayout(event.d.certificateLayout);
  return <>
    {manageRegistrations && <p><a className="btn outline" href={"/admin/attendance/teams?parent=" + event.id}>Registrations and teams</a></p>}
    {editCertificate && <details className="event-admin-details">
      <summary>Certificate template</summary>
      <p>Export your signed, nameless Canva certificate as a landscape PNG or JPG (under 4 MB). Leave space for the participant name, certificate ID and verification QR.</p>
      <p><a className="textlink" href={"/download/" + event.id + "?certificate-preview=1"} target="_blank" rel="noreferrer">Preview saved certificate (sample PDF)</a></p>
      {issued ? <p>Design locked · {issued} certificates issued.</p> :
        <Form v={v} op={"admin:certificate-template:events:" + event.id + ":" + event.revision} button="Save certificate template" upload>
          <small>{event.d.certificateTemplate ? "Current custom template saved. Leave file empty to adjust placement." : "No custom template. Default E-Cell certificate is used."}</small>
          <CertificatePlacement initial={layout} background={event.d.certificateTemplate ? "/download/" + event.id + "?certificate-background=1&v=" + event.revision : undefined} />
          {event.d.certificateTemplate && <Field name="removeTemplate" label="Remove custom template and use the default" type="checkbox" required={false} />}
        </Form>}
    </details>}
    {deleteEvent && <details className="event-admin-details dangerous">
      <summary>Delete event and registrations</summary>
      <p>Permanently deletes all registered students' event entries, pending teams, uploaded presentations, attendance, gallery and issued certificate codes. Student accounts and independent idea submissions are retained. Existing emailed certificates will no longer verify.</p>
      <Form v={v} op={"admin:delete-event-data:events:" + event.id + ":" + event.revision} button="Permanently delete event" danger>
        <Field name="confirmDelete" label={"Type DELETE " + event.d.slug + " to confirm"} max={250} />
        <Field name="notify" type="checkbox" label="Email affected students about the cancellation" required={false} />
      </Form>
    </details>}
  </>;
}

export async function RegistrationOverview({ v, event }: { v: View; event: Item }) {
  const a = v.admin!;
  const items = await eventRegistrations(event);
  const counts = registrationCounts(items);
  const search = (v.query.q || "").trim().slice(0,100);
  const allGroups = registrationGroups(items);
  const groups = allGroups.filter(group => !search || group.some(row => {
    const d = registrationData(row,event);
    return [d.name,d.team,d.roll,d.email].some(value => value?.toLowerCase().includes(search.toLowerCase()));
  }));
  const pageSize = 20;
  const page = Math.min(Math.max(1, Number.parseInt(v.query.page, 10) || 1), Math.max(1, Math.ceil(groups.length / pageSize)));
  const url = "/admin/attendance/teams?" + new URLSearchParams({parent:event.id,q:search}) + "&page=";
  const label = event.d.teamSize ? "Teams" : "Registrations";
  return <>
    <p><a className="textlink" href={"/admin/attendance?parent=" + event.id}>← Attendance</a>{can(a, "events") && <> · <a className="textlink" href={"/admin/events/" + event.id}>Event settings</a></>}</p>
    <h2>{event.d.title}</h2>
    <p>{ist(event.d.starts)} · {event.d.venue}</p>
    <div className="event-reg-stats">
      {[
        ...(event.d.teamSize ? [["Complete teams", counts.teams], ["Pending teams", counts.pending]] : []),
        ["Confirmed students", counts.confirmed], ["Attended", counts.attended], ["Waitlisted", counts.waitlisted],
        ["Seats occupied", counts.confirmed + counts.attended + " / " + event.d.capacity],
      ].map(([text, number]) => <div key={text}><strong>{number}</strong><small>{text}</small></div>)}
    </div>
    <Form v={v} op={"admin:event-export:attendance:" + event.id} button="Download registration sheet (CSV)" />
    <p className="helptext">Includes pending teams, individual registrations, team roles, identity, answers and private presentation links. Open in Excel or Google Sheets.</p>
    <form className="event-team-search" method="get" action="/admin/attendance/teams">
      <input type="hidden" name="parent" value={event.id} />
      <Field name="q" label="Search team, name, roll or email" value={search} required={false} max={100} />
      <button className="btn outline" type="submit">Search</button>
      {search && <a className="textlink" href={"/admin/attendance/teams?parent=" + event.id}>Clear search</a>}
    </form>
    <h3>{label} · {groups.length}{search && " of " + allGroups.length}</h3>
    {!groups.length && empty(search ? "No matching registrations." : "No registrations yet.")}
    {groups.slice((page - 1) * pageSize, page * pageSize).map(group => {
      const leader = group.find(r => r.d.role === "Captain") || group[0];
      const pending = leader.kind === "rosters";
      return <details className="event-team" key={leader.id}>
        <summary>
          <strong>{leader.d.team || leader.d.name}</strong>
          <small>{pending ? "Pending" : leader.d.team ? "Registered team" : leader.d.status}
            {leader.d.team && " · " + group.length + "/" + event.d.teamSize}
            {!pending && leader.d.team && " · " + group.filter(r => r.d.status === "Attended").length + " attended"}
          </small>
        </summary>
        {group.map(row => {
          const d = registrationData(row, event);
          const answers = JSON.parse(d.answers || "{}") as Record<string,string>;
          return <div className="event-member" key={row.id}>
            <h4>{d.name} {d.role && <small>· {d.role}</small>}</h4>
            <p>{[d.roll,d.branch,d.email,d.status].filter(Boolean).join(" · ")}</p>
            {Object.keys(answers).length > 0 && <dl>{Object.entries(answers).map(([key,value]) =>
              <div key={key}><dt>{key}</dt><dd>{value || "—"}</dd></div>)}</dl>}
            {d.presentation && <p><a className="textlink" href={"/download/" + row.id + "?deck=1"}>Download presentation</a> · Scan files before opening.</p>}
            {!pending && <a className="textlink" href={"/admin/attendance/" + row.id}>Attendance record</a>}
          </div>;
        })}
        {a.role === "director" && can(a, "attendance", "delete") && <details className="dangerous">
          <summary>{leader.d.team ? "Remove entire team" : "Remove registration"}</summary>
          <p>Removes these event records and submitted files; any issued tickets and certificates become invalid.</p>
          <Form v={v} op={"admin:remove-registration:attendance:" + leader.id + ":" + leader.revision} button={leader.d.team ? "Remove team" : "Remove registration"} danger>
            <Field name="confirmDelete" label="Type DELETE to confirm" max={12} />
            <Field name="notify" type="checkbox" label="Email affected students" required={false} />
          </Form>
        </details>}
      </details>;
    })}
    {groups.length > pageSize && <div className="inline">
      {page > 1 && <a href={url + (page - 1)}>Previous</a>}
      <span>Page {page} of {Math.ceil(groups.length / pageSize)}</span>
      {page * pageSize < groups.length && <a href={url + (page + 1)}>Next</a>}
    </div>}
  </>;
}
