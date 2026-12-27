import { passDetails } from "./entry-pass";
import { issuedCount, eventRegistrations, registrationData } from "./event-registrations";
import { saveCertificateImage, layoutFromFields } from "./certificate";
import { registrationSpec } from "./registration";
import { reportFromForm, reportFromSections } from "./event-report";
import { pdfEnvelope } from "./pdf-upload";
import { queuedPdf } from "./provider";
import { mailEnabled } from "./provider";
import { currentStudent } from "./identity";
import type { Student } from "./db";
import { z } from "zod";
import { can, type Outcome } from "./auth";
import { check, local, sections, id, text, ist, sign, origin } from "./core";
import { sql, rows, one, get, update, add, list, lock, type Item, type Admin, type Data } from "./db";
import { exportRows } from "./admin-page";
import { inTransaction } from "./db";
import { mail, queueBroadcast, queueEventMail } from "./mail";
import { photo, file, pdf, store } from "./media";
import {
  registrationOpen,
  checkInOpen,
  ordered,
  catalog,
  state,
  overlap,
  branches,
  settings,
  validate,
  photos,
  repeat,
  isSetting,
  visible,
  inbox,
} from "./catalog";

// Quote every value and neutralize spreadsheet formula prefixes.
export const csvCell = (value: string) =>
  '"' + (/^[\t\r\n]|^\s*[=+@-]/.test(value) ? "'" : "") + value.replaceAll('"', '""') + '"';

// Merge historical question headers while preserving each submitted snapshot.
export function csv(items: Item[], currentYears = new Map<string, string>()) {
  const answers = (record: Item): Data => JSON.parse(record.d.answers || "{}");
  const prompts = [...new Set(items.flatMap((record) => Object.keys(answers(record))))];
  const presentation = items.some(record => ["attendance", "rosters"].includes(record.kind));
  const line = (cells: string[]) => cells.map((value) => csvCell(value || "")).join(",");
  const out = [
    line([
      "Name",
      "Email",
      "Roll",
      "Branch",
      "Year",
      "Current year",
      "Role",
      "Team",
      "Round or event",
      "Status",
      ...(presentation ? ["Presentation (admin link)"] : []),
      ...prompts,
      "Created (IST)",
      "Attendance time (IST)",
    ]),
  ];
  for (const record of items.sort((left, right) => +left.created - +right.created)) {
    const data = record.d;
    const responses = answers(record);
    out.push(
      line([
        data.name,
        data.email,
        data.roll,
        data.branch,
        data.year,
        currentYears.get(record.owner || "") || "",
        data.role,
        data.team,
        data.title,
        data.status,
        ...(presentation ? [data.presentation ? origin() + "/download/" + record.id + "?deck=1" : ""] : []),
        ...prompts.map((prompt) => (Object.hasOwn(responses, prompt) ? responses[prompt] : "")),
        ist(record.created),
        data.checked ? ist(data.checked) : "",
      ]),
    );
  }
  return new Response(out.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv;charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Disposition": 'attachment; filename="council.csv"',
    },
  });
}

// A gallery requires both publication flags and an event that has ended.
export const galleryBadge = (event: Item, photoEntry: Item) =>
  event.d.published !== "yes"
    ? "Hidden: event is unpublished"
    : event.d.ends > local()
      ? "Hidden: event has not ended"
      : photoEntry.d.published !== "yes"
        ? "Hidden: photo is private"
        : "Visible";

// Bind the ticket to a single registration and its random secret.
export const ticket = (record: Item) =>
  record.id + "." + sign("ticket:" + record.id + ":" + record.d.ticket);
export async function confirmSeat(registration: Item, event: Item, members: string[] = []) {
  const d = registration.d;
  await mail(
    registration.d.email,
    "Registration confirmed",
    ["Hi " + d.name + ",", "", "Your registration is confirmed for " + d.title + ".",
      d.team ? "Team: " + d.team : "Registration: Individual",
      d.role ? "Role: " + d.role : "",
      members.length ? "Team members: " + members.join(", ") : "",
      "When: " + ist(event.d.starts) + " – " + ist(event.d.ends),
      "Venue: " + event.d.venue, "",
      "Your personal admission QR is attached. Show it at check-in (opens two hours before the event).",
      "View registration and ticket: " + origin() + "/dashboard",
      "", "E-Cell KNIT Sultanpur"].filter(Boolean).join("\n"),
    { ticket: ticket(registration), pass: passDetails(event.d, d) },
  );
}
// Both submission and scheduling run inside the signed action transaction.
export async function reserveSlot(mentor: string, slot: string, except?: string) {
  await lock("mentor:" + mentor + ":" + slot);
  const conflict = await one(
    sql`select id from records where kind='requests' and parent=${mentor} and d->>'slot'=${slot} and d->>'status' in ('Requested','Accepted','Rescheduled') and id is distinct from ${except ?? null}::uuid limit 1`,
  );
  check(!conflict, "This mentor slot is already reserved.", 409);
}

// Call with the event locked, in the same transaction that freed the seats.
export async function promote(eventId: string, seats = 1) {
  const event = await get("events", eventId, true);
  if (!event || event.d.teamSize || !registrationOpen(event.d)) return;
  const waiting = await rows(
    sql`select * from records where kind='attendance' and parent=${eventId}
      and d->>'status'='Waitlisted' order by created,pos,id limit ${seats} for update`,
  );
  for (const registration of waiting)
    await confirmSeat(await update(registration, { ...registration.d, status: "Confirmed" }), event);
}

// Only the holder of this signed subscription link can opt out.
export function unsubscribe(subscriber: { id: string; secret: string }) {
  return (
    origin() + "/newsletter/remove/" + subscriber.id + "/" + sign("unsubscribe:" + subscriber.secret)
  );
}

// Authorize each council action against the locked session and record revision.
export async function manage(
  admin: Admin,
  parts: string[],
  fields: Data,
  form: FormData,
): Promise<Outcome | Response> {
  const [, action, kind, key, revision] = parts;
  check(kind !== "analytics");
  check(Object.hasOwn(sections, kind) && can(admin, kind));
  const to = "/admin/" + kind;
  const allowed = (permission: string) => check(can(admin, kind, permission));
  if (action === "export") {
    allowed("export");
    check(["applications", "attendance", "ideas"].includes(kind));
    const selected = z.array(id).parse(form.getAll("selected"));
    const items = await exportRows(kind, fields, selected);
    if (kind === "ideas")
      return new Response(
        [
          ["Title", "Concept", "Email", "Status", "Created (IST)"],
          ...items.map((record) => [
            record.d.title,
            record.d.concept,
            record.d.email,
            record.d.status,
            ist(record.created),
          ]),
        ]
          .map((row) => row.map(csvCell).join(","))
          .join("\r\n"),
        {
          headers: {
            "Content-Type": "text/csv;charset=utf-8",
            "Content-Disposition": "attachment; filename=ideas.csv",
            "Cache-Control": "private, no-store",
          },
        },
      );
    // Keep the original year and display today's value separately for council exports.
    const years = new Map<string, string>();
    for (const student of await rows<Student>(
      sql`select * from students where id in (select owner from records where kind=${kind})`,
    )) {
      const member = currentStudent(student);
      if (member) years.set(student.id, member.alumni ? "Alumni" : String(member.year || ""));
    }
    return csv(items, years);
  }
  if (action === "event-export") {
    check(kind === "attendance" && can(admin, kind, "export"));
    const event = await get("events", id.parse(key));
    check(event);
    const items = (await eventRegistrations(event)).map(row => ({ ...row, d: registrationData(row, event) }));
    const sheet = csv(items);
    const headers = new Headers(sheet.headers);
    headers.set("Content-Disposition", 'attachment; filename="' + event.d.slug + '-registrations.csv"');
    return new Response("\uFEFF" + await sheet.text(), {headers});
  }
  if (action === "remove-registration") {
    check(kind === "attendance" && admin.role === "director" && can(admin, kind, "delete"));
    const record = await one<Item>(sql`select * from records where id=${id.parse(key)} and kind in ('attendance','rosters')`);
    check(record?.parent && fields.confirmDelete === "DELETE", "Type DELETE to confirm removal.");
    const event = await get("events", record.parent, true);
    check(event);
    const current = await get(record.kind, record.id, true);
    check(current && String(current.revision) === revision, "Registration changed. Reload.", 409);
    const group = await rows<Item>(sql`select * from records where parent=${event.id} and kind=${current.kind}
      and ${current.kind === "rosters" ? sql`d->>'code'=${current.d.code}`
        : current.d.team ? sql`d->>'team'=${current.d.team}` : sql`id=${current.id}`} for update`);
    check(group.length > 0);
    for (const member of group) {
      if (fields.notify === "yes") {
        const recipient = member.d.email || (await one<{email:string}>(sql`select email from students where id=${member.owner}`))?.email;
        if (recipient) await mail(recipient, "Registration cancelled",
          "Your registration for " + event.d.title + (member.d.team ? " (team " + member.d.team + ")" : "") +
          " was removed by the E-Cell council. Any issued ticket or certificate is no longer valid.");
      }
      await rows(sql`delete from records where id=${member.id}`);
    }
    if (!event.d.teamSize && current.kind === "attendance" && current.d.status === "Confirmed") await promote(event.id);
    await rows(sql`insert into activity(staff,section,action) values(${admin.id},'attendance',${"Removed registration group " + current.id + " (" + group.length + ")"})`);
    return { to: "/admin/attendance/teams?parent=" + event.id };
  }
  if (action === "delete-event-data") {
    check(kind === "events" && admin.role === "director" && can(admin, kind, "delete"));
    const event = await get("events", id.parse(key), true);
    check(event && String(event.revision) === revision, "Event changed. Reload.", 409);
    check(fields.confirmDelete === "DELETE " + event.d.slug, "Type DELETE followed by the event slug.");
    const registrations = await eventRegistrations(event);
    if (fields.notify === "yes") await queueEventMail("Event cancelled", registrations.flatMap(member => {
      const to = member.d.email || member.accountEmail;
      return to ? [{ to, body: event.d.title + " has been removed by the E-Cell council. Tickets and issued certificates are no longer valid." }] : [];
    }));
    // Unlink independently submitted ideas rather than deleting their authors' work.
    await rows(sql`update records set parent=null,
      d=case when d->>'status'='Scheduled' then d||'{"status":"Shortlisted"}'::jsonb else d end,
      revision=revision+1 where parent=${event.id} and kind='ideas'`);
    await rows(sql`delete from records where parent=${event.id} and kind in ('attendance','rosters','gallery')`);
    await rows(sql`delete from records where id=${event.id}`);
    await rows(sql`insert into activity(staff,section,action) values(${admin.id},'events',${"Deleted event " + event.id + " with " + registrations.length + " registration records"})`);
    return { to };
  }
  if (action === "certificate-template") {
    check(kind === "events" && admin.role === "director" && can(admin, kind, "edit"));
    const event = await get("events", id.parse(key), true);
    check(event && String(event.revision) === revision, "Event changed. Reload.", 409);
    check(!(await issuedCount(event.id)), "The certificate design is locked after the first certificate is issued.", 409);
    const data = { ...event.d };
    await lock("files");
    if (fields.removeTemplate === "yes") {
      delete data.certificateTemplate;
      delete data.certificateLayout;
    } else {
      const upload = file(form, "certificateImage");
      if (upload) data.certificateTemplate = await saveCertificateImage(upload);
      check(data.certificateTemplate, "Upload a Canva certificate image first.");
      data.certificateLayout = layoutFromFields(fields);
    }
    await update(event, data);
    await rows(sql`insert into activity(staff,section,action) values(${admin.id},'events','Certificate template updated')`);
    return { to: "/admin/events/" + event.id };
  }
  check(kind !== "jobs");
  if (kind === "rounds") await lock("rounds");
  if (isSetting(kind)) await lock(kind);
  if (kind !== "students")
    await rows(sql`insert into activity(staff,section,action) values(${admin.id},${kind},${action})`);
  if (kind === "students") {
    check(admin.role === "director" && action === "offset");
    allowed("edit");
    const student = await one<Student>(sql`select * from students where id=${id.parse(key)} for update`);
    const offset = z
      .string()
      .regex(/^(0|-[1-9]|-10)$/)
      .transform(Number)
      .parse(fields.offset);
    check(
      student?.program && currentStudent({ ...student, year_offset: offset }),
      "Choose a valid repeat-year offset.",
      400,
    );
    await rows(sql`update students set year_offset=${offset} where id=${key}`);
    await rows(
      sql`insert into activity(staff,section,action) values(${admin.id},'students',${"Year offset " + student.id + " " + student.year_offset + " to " + offset})`,
    );
    return { to: to + "?q=" + student.roll + "&ok=1" };
  }
  if (action === "order") {
    allowed("edit");
    check(ordered.includes(kind));
    await lock("order:" + kind);
    const ids = z.array(id).parse(form.getAll("item"));
    const all = await list(kind);
    check(
      ids.length === all.length &&
        new Set(ids).size === all.length &&
        all.every((record) => ids.includes(record.id)),
      "List changed. Reload before ordering.",
      409,
    );
    for (const [index, recordId] of ids.entries())
      await rows(sql`update records set pos=${index + 1} where id=${recordId} returning kind,d`);
    return { to };
  }
  if (action === "scan") {
    allowed("edit");
    check(kind === "attendance");
    const event = await get("events", id.parse(key), true);
    check(event && event.d.published === "yes" && event.d.mode === "Internal");
    check(
      checkInOpen(event.d),
      "Outside the check-in window. Check in from two hours before start until two hours after end.",
      400,
    );
    const input = text(120).parse(fields.lookup);
    const registration = await one(
      sql`select * from records where parent=${key} and kind='attendance' and (d->>'roll'=${input.toUpperCase()} or id::text=${input.split(".")[0]}) for update`,
    );
    check(
      registration &&
        registration.d.status === "Confirmed" &&
        (!input.includes(".") || ticket(registration) === input) &&
        (registration.d.roll === input.toUpperCase() || ticket(registration) === input),
      "Ticket invalid, already checked in or not confirmed.",
      400,
    );
    await update(registration, { ...registration.d, status: "Attended", checked: local() });
    return { to: to + "/scan?parent=" + key + "&ok=1" };
  }
  if (action === "release") {
    check(admin.role === "director" && kind === "attendance" && can(admin, kind, "edit"), "Only directors can release certificates.", 403);
    const candidate = await get("attendance", id.parse(key));
    check(candidate?.parent);
    const event = await get("events", candidate.parent, true);
    const item = await get("attendance", candidate.id, true);
    check(event && item && String(item.revision) === revision && item.d.status === "Attended", "Attendance changed. Reload.", 409);
    check(event.d.ends <= local(), "The event has not ended.", 400);
    const issued = await rows<Item>(
      sql`update records set d=d||jsonb_build_object('certificate',replace(gen_random_uuid()::text,'-','')),revision=revision+1
      where kind='attendance' and parent=${event.id} and d->>'status'='Attended' and not (d ? 'certificate') returning *`,
    );
    await queueEventMail("Participation certificate", issued.map(member => ({
      to: member.d.email,
      body: "Hi " + member.d.name + ",\n\nYour certificate for " + member.d.title +
        " is ready. The PDF is attached.\nCertificate ID: " + member.d.certificate +
        "\nVerify: " + origin() + "/verify/" + member.d.certificate + "\nDashboard: " + origin() + "/dashboard",
      certificate: { id: member.id, code: member.d.certificate },
    })));
    return { to: to + "?parent=" + event.id };
  }
  const item = key === "new" ? undefined : await get(kind, id.parse(key), true);
  if (key !== "new")
    check(
      item && String(item.revision) === revision,
      "This entry changed. Reload before continuing.",
      409,
    );
  if (action === "delete") {
    allowed("delete");
    check(item && !isSetting(kind) && !["attendance", "reports"].includes(kind));
    if (kind === "events")
      check(
        !(await one(
          sql`select id from records where parent=${key} and kind in ('attendance','rosters') limit 1`,
        )),
        "This event has registered students or pending teams.",
        409,
      );
    if (kind === "events") await rows(sql`delete from records where kind='gallery'  and parent=${key}`);
    if (kind === "resources" && item.d.pendingPdf)
      await rows(sql`delete from media_files where name=${item.d.pendingPdf}`);
    await rows(sql`delete from records where id=${key}`);
    return { to };
  }
  allowed(item || isSetting(kind) ? "edit" : "create");
  if (action === "undo") {
    check(kind === "attendance" && item && item.d.status === "Attended");
    check(!item.d.certificate, "Cannot undo after certificate release.", 409);
    const data = { ...item.d };
    delete data.checked;
    await update(item, { ...data, status: "Confirmed" });
    return { to: to + "?parent=" + item.parent };
  }
  if (action === "send") {
    allowed("export");
    check(
      kind === "posts" && item && visible(item) && mailEnabled() && !item.d.sent,
      "Check publication, SMTP and prior sends.",
      400,
    );
    await inTransaction(async () => {
      await queueBroadcast(item.d.title + "\n" + origin() + "/blog/" + item.d.slug, unsubscribe);
      await update(item, { ...item.d, sent: local() });
    });
    return { to };
  }
  if (action === "transition") {
    check(kind === "rounds" && item);
    const data = { ...item.d };
    const roundState = state(item);
    if (roundState === "Draft") {
      await overlap(data, key);
      check(data.ends > local(), "Choose a future deadline.", 400);
      data.state = "Active";
    } else if (roundState === "Scheduled") data.state = "Draft";
    else if (roundState === "Open") {
      check(data.starts < local(), "Wait until the next minute before closing.", 400);
      data.ends = local();
    } else {
      check(
        roundState === "Closed" && (data.results || data.link),
        "Save results or a results link first.",
        400,
      );
      data.state = "Results released";
    }
    await update(item, data);
    return { to };
  }
  check(action === "save" && Object.hasOwn(catalog, kind) && (!inbox.includes(kind) || item));
  if (kind === "resources" && fields.category === "new") {
    check(can(admin, "categories", "create"));
    const category = validate("categories", {
      name: fields.categoryName || "",
      published: fields.publishCategory || "",
    }, []);
    await lock("resource-category-name");
    check(
      !(await one(sql`select id from records where kind='categories'
        and lower(trim(d->>'name'))=lower(trim(${category.name})) limit 1`)),
      "This category already exists. Select it from the list.",
      400,
    );
    // The submit transaction rolls this back if the resource or upload fails.
    fields = { ...fields, category: (await add("categories", category)).id };
  }
  const data = validate(kind, fields, branches(await settings()));
  if (kind === "events") {
    if (item?.d.certificateTemplate) data.certificateTemplate = item.d.certificateTemplate;
    if (item?.d.certificateLayout) data.certificateLayout = item.d.certificateLayout;
    if (data.mode === "Internal") {
      const spec = registrationSpec(fields.registrationForm ?? item?.d.registrationForm ?? "[]");
      if (spec) data.registrationForm = spec;
    }
    // New forms explicitly include the report editor. Preserve existing report
    // content for older form clients, rather than erasing it on a base edit.
    if (fields.reportEdit === "yes") {
      const report = fields.reportLayout === "sections"
        ? reportFromSections(fields, form, data.ends, local())
        : reportFromForm(fields, data.ends, local());
      if (report) data.report = JSON.stringify(report);
    } else if (item?.d.report) data.report = item.d.report;
  }
  let parent = item?.parent ?? null;
  if (kind === "rounds") {
    Object.assign(data, repeat(form));
    data.state = item?.d.state || "Draft";
    if (item && state(item) === "Results released")
      check(
        (data.results || data.link) && data.ends <= local(),
        "Released results require text or a link and a past deadline.",
        400,
      );
    if (item && item.d.state !== "Draft" && state(item) !== "Scheduled")
      check(
        item.d.starts === data.starts && (state(item) === "Open" || data.ends <= local()),
        "A started round cannot be moved or reopened.",
        400,
      );
    if (data.state === "Active") await overlap(data, item?.id || null);
  }
  if (kind === "startups") {
    const ids = z
      .array(id)
      .max(50)
      .parse(
        Object.keys(fields)
          .filter((field) => field.startsWith("person") && fields[field] === "yes")
          .map((field) => field.slice(6)),
      );
    for (const field of ids) {
      const founder = await get("people", field);
      check(founder && (can(admin, "people") || visible(founder)));
    }
    data.people = ids.join(",");
    check(data.founders || data.people, "Add at least one founder.", 400);
  }
  if (kind === "posts" && item?.d.sent) data.sent = item.d.sent;
  let vacancies = 0;
  if (kind === "events" && item) {
    const registrations = await list("attendance", sql`parent=${key}`);
    const pending = await one(
      sql`select id from records where parent=${item.id} and kind='rosters' limit 1`,
    );
    if (pending || (item.d.teamSize && registrations.length))
      check(item.d.registrationForm === data.registrationForm, "Team questions are locked after the first team starts.", 409);
    if (pending || registrations.length)
      check(
        (item.d.teamSize || "") === (data.teamSize || ""),
        "Team size is locked once students register.",
        409,
      );
    if (pending) check(data.mode === "Internal", "Keep team registration internal.", 409);
    const occupied = registrations.filter(
      (registration) => registration.d.status !== "Waitlisted",
    ).length;
    if (registrations.length)
      check(
        data.mode === "Internal" && Number(data.capacity) >= occupied,
        "Keep internal registration and enough seats for confirmed students.",
        400,
      );
    if (registrations.length > occupied && Number(data.capacity) > occupied)
      vacancies = Number(data.capacity) - occupied;
    if (registrations.some((registration) => registration.d.certificate))
      check(data.ends <= local(), "Certificates have already been released.", 400);
  }
  if (photos.includes(kind) || kind === "resources") {
    await lock("files");
    const document = kind === "resources";
    const upload = file(form, "asset");
    if (upload) {
      if (document && queuedPdf()) {
        check(upload.size <= 4000000, "Select a PDF up to 4 MB.", 413);
        data.pendingPdf = await store(await pdfEnvelope(upload), "pdf");
        data.published = "";
      } else if (document) data.pdf = await pdf(upload);
      else
        Object.assign(
          data,
          await photo(Buffer.from(await upload.arrayBuffer()), ["people", "mentors"].includes(kind)),
        );
    } else if (!fields.clear && item)
      for (const field of ["photo", "thumb", "pdf"]) if (item.d[field]) data[field] = item.d[field];
    if (document) {
      if (item?.d.pendingPdf) {
        if (fields.clear || upload)
          await rows(sql`delete from media_files where name=${item.d.pendingPdf}`);
        else {
          check(!data.published, "Wait for the scan, then reload before publishing.", 409);
          data.pendingPdf = item.d.pendingPdf;
        }
      }
      check(data.pdf || data.pendingPdf || data.link, "Attach a PDF or enter a link.", 400);
      const category = await get("categories", data.category);
      check(category && (can(admin, "categories") || visible(category)));
      parent = data.category;
      delete data.category;
    }
  }
  if (item && inbox.includes(kind)) {
    if (kind === "applications") check(item.d.status !== "Withdrawn");
    if (kind === "ideas") {
      parent = null;
      if (data.event) {
        const event = await get("events", data.event);
        check(event && visible(event), "Choose a published event.", 400);
        parent = event.id;
        delete data.event;
      }
    }
    if (kind === "pitches") {
      check(item.d.status !== "Withdrawn", "This pitch was withdrawn.", 409);
      check(
        data.status !== "Referred to IISF" || item.d.referral === "yes",
        "The student did not consent to referral.",
        400,
      );
      check(data.status !== "Changes requested" || data.note, "Explain the requested changes.", 400);
      await mail(
        item.d.email,
        "Startup review update",
        "Your submission is now marked " + data.status + ". Sign in to see feedback.",
      );
    }
    if (kind === "requests") {
      if (data.status !== "Declined") {
        check(data.slot > local(), "Choose a future time.", 400);
        check(item.parent);
        await reserveSlot(item.parent, data.slot, item.id);
      }
      await mail(
        item.d.email,
        "Mentor session update",
        item.d.title + " · " + data.status + " · " + ist(data.slot),
      );
    }
    if (kind === "reports" && ["Suspend listing", "Reinstate listing"].includes(data.status)) {
      await rows(
        sql`update students set suspended=${data.status === "Suspend listing"} where id=${item.peer}`,
      );
    }
    await update(item, { ...item.d, ...data }, parent);
  } else {
    const saved = item ? await update(item, data, parent) : await add(kind, data, null, parent);
    if (kind === "events") {
      for (const photoEntry of await list("gallery", sql`parent=${saved.id}`)) {
        if (fields["remove" + photoEntry.id]) {
          allowed("delete");
          await rows(sql`delete from records where id=${photoEntry.id}`);
        } else if (fields["caption" + photoEntry.id] !== undefined)
          await update(photoEntry, {
            ...photoEntry.d,
            caption: text(240, 0).parse(fields["caption" + photoEntry.id]),
            published: fields["show" + photoEntry.id] === "yes" ? "yes" : "",
          });
      }
      const galleryFile = file(form, "gallery");
      if (galleryFile)
        await add(
          "gallery",
          {
            ...(await photo(Buffer.from(await galleryFile.arrayBuffer()))),
            caption: text(240, 0).parse(fields.caption || ""),
            published: fields.show === "yes" ? "yes" : "",
          },
          null,
          saved.id,
        );
      if (item)
        await rows(
          sql`update records set d=jsonb_set(d,'{title}',to_jsonb(${saved.d.title}::text)),revision=revision+1 where kind='attendance' and parent=${saved.id} and d->>'title' is distinct from ${saved.d.title}`,
        );
      if (vacancies > 0) await promote(saved.id, vacancies);
      if (galleryFile) return { to: to + "/" + saved.id };
    }
  }
  return { to: to + "?ok=1" };
}
