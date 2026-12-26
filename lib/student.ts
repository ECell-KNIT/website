import { responseFor, savePresentation } from "./registration";
import { mailEnabled } from "./provider";
import { privacyRequests } from "./consent";
import { z } from "zod";
import { sql, rows, one, get, add, list, lock, update, type Data, type Student, type Item } from "./db";
import { check, text, email, id, local, datetime, sign, token, origin, ist, same } from "./core";
import { branches, years, settings, registrationOpen, state, visible } from "./catalog";
import { rollPattern, currentStudent, alumniMessage, isKnit } from "./identity";
import { attempt } from "./auth";
import { mail } from "./mail";
import { snapshot, apply } from "./submission";
import { confirmSeat, promote, reserveSlot } from "./manage";

// Lock the event before counting seats so concurrent requests cannot overbook.
export async function register(eventId: string, student: Student, form = new FormData()) {
  check(!student.alumni, alumniMessage);
  const event = await get("events", id.parse(eventId), true);
  check(event && !event.d.teamSize && registrationOpen(event.d), "Registration is closed.", 409);
  const occupied = await one<{ n: number }>(
    sql`select count(*)::int n from records where kind='attendance' and parent=${eventId} and d->>'status'<>'Waitlisted'`,
  );
  const status = occupied!.n >= Number(event.d.capacity) ? "Waitlisted" : "Confirmed";
  const response = await responseFor(event.d, form);
  const registration = await add(
    "attendance",
    { ...snapshot(student), ...response.data, title: event.d.title, status, ticket: token() },
    student.id,
    eventId,
  );
  await savePresentation(registration.id, response.deck);
  if (status === "Confirmed") await confirmSeat(registration, event);
  else
    await mail(
      student.email,
      "Waitlist",
      event.d.title + " · You are on the waitlist. We will email you if a seat opens.",
    );
  return registration;
}

// Use registration lock order and offer the freed seat in the same transaction.
export async function cancel(key: string, student: Student) {
  const registration = await get("attendance", id.parse(key));
  check(registration?.owner === student.id);
  const event = await get("events", registration.parent!, true);
  const current = await get("attendance", key, true);
  check(
    event && current && !event.d.teamSize && event.d.starts > local() && current.d.status !== "Attended",
    "This ticket cannot be cancelled.",
    409,
  );
  await rows(sql`delete from records where id=${key}`);
  if (current.d.status === "Confirmed") await promote(event.id);
}

// Rotate a pending opt-in only when a confirmation can actually be queued.
export async function newsletter(parts: string[], fields: Data) {
  const [action, key, proof] = parts;
  if (action === "subscribe") {
    const to = email.parse(fields.email);
    const reply = "If eligible, you will receive a confirmation email.";
    if (!(await attempt("subscribe-confirm:" + to, 3, 900))) return reply;
    const secret = token();
    const subscriber = await one<{ id: string }>(
      sql`insert into subscribers(email,secret) values(${to},${secret}) on conflict(email) do update set secret=excluded.secret,created=now() where not subscribers.confirmed returning id`,
    );
    if (subscriber)
      await mail(
        to,
        "Confirm your subscription",
        "Confirm newsletter signup: " +
          origin() +
          "/newsletter/confirm/" +
          subscriber.id +
          "/" +
          sign("confirm:" + secret),
      );
    return reply;
  }
  const subscription = await one<{ secret: string; confirmed: boolean; created: Date }>(
    sql`select * from subscribers where id=${id.parse(key)} for update`,
  );
  check(
    subscription &&
      same(sign((action === "confirm" ? "confirm:" : "unsubscribe:") + subscription.secret), proof),
  );
  if (action === "confirm") {
    check(
      !subscription.confirmed && Date.now() - subscription.created.getTime() < 2 * 86400000,
      "This confirmation has expired.",
      400,
    );
    await rows(sql`update subscribers set confirmed=true where id=${key}`);
    return "Subscription confirmed.";
  }
  check(action === "remove");
  await rows(sql`delete from subscribers where id=${key}`);
  return "You have been unsubscribed.";
}

// Blocking in either direction hides the pair.
export async function blocked(student: string, other: string) {
  return !!(await one(
    sql`select id from records where kind='blocks' and ((owner=${student} and peer=${other}) or (peer=${student} and owner=${other}))`,
  ));
}

// A connection can be initiated by either student.
export const pair = (student: string, other: string) =>
  sql`((owner=${student} and peer=${other}) or (peer=${student} and owner=${other}))`;

// Serialize visibility changes and connection decisions to avoid crossing a block.
export async function community(action: string, key: string, fields: Data, student: Student) {
  if (!["unlist", "block", "report"].includes(action)) {
    const actor = currentStudent(student);
    check(actor && !actor.alumni, alumniMessage);
  }
  await lock("community");
  const own = (await list("profiles", sql`owner=${student.id}`))[0];
  if (action === "listing") {
    check(!student.suspended);
    const profile = z
      .object({
        skills: text(240),
        interests: text(240),
        looking: text(240),
        pitch: text(600),
        published: z.enum(["yes", ""]).default(""),
      })
      .parse(fields);
    check(
      !/@/.test(
        [profile.skills, profile.pitch, profile.interests, profile.looking, student.name].join(""),
      ),
      "Keep email addresses out of the directory.",
      400,
    );
    if (own) await update(own, profile);
    else await add("profiles", profile, student.id);
    return;
  }
  if (action === "unlist") {
    await rows(
      sql`delete from records where (kind='profiles' and owner=${student.id}) or (kind='connections' and (owner=${student.id} or peer=${student.id}))`,
    );
    return;
  }
  const other = id.parse(key);
  check(other !== student.id);
  const target = await one(
    sql`select r.* from records r join students s on s.id=r.owner where kind='profiles' and owner=${other} and not s.suspended and d->>'published'='yes'`,
  );
  const existing = await one(
    sql`select * from records where kind='connections' and ${pair(student.id, other)}`,
  );
  check(target || existing);
  if (action === "block") {
    if (existing) await rows(sql`delete from records where id=${existing.id}`);
    await add("blocks", {}, student.id, null, other);
    return;
  }
  check(!(await blocked(student.id, other)) && target);
  if (action === "report") {
    await add(
      "reports",
      {
        reason: text(800).parse(fields.reason),
        name: target.d.pitch,
        details: target.d.skills + " · " + target.d.interests + " · " + target.d.looking,
        status: "Open",
      },
      student.id,
      null,
      other,
    );
    return;
  }
  const peer = await one<Student>(sql`select * from students where id=${other}`);
  const member = peer && currentStudent(peer);
  check(member && !member.alumni, alumniMessage);
  check(!student.suspended && own && visible(own), "Publish your profile to connect.", 400);
  if (action === "connect") {
    check(!existing);
    await add("connections", { status: "Pending" }, student.id, null, other);
    return;
  }
  check(
    existing &&
      existing.peer === student.id &&
      existing.d.status === "Pending" &&
      ["accept", "decline"].includes(action),
  );
  await update(existing, { status: action === "accept" ? "Accepted" : "Declined" });
}

// Dispatch student forms using the session owner, never a submitted student ID.
export async function studentAction(parts: string[], fields: Data, student: Student, form = new FormData()) {
  const [action, key] = parts;
  if (action === "privacy") {
    const kind = z.enum(privacyRequests).parse(fields.kind);
    const scope = text(150).parse(fields.scope);
    const to = (await settings()).contact.email;
    check(
      to && mailEnabled(),
      "Contact the professor in charge. Online privacy requests are unavailable.",
      503,
    );
    check(
      await attempt("privacy:" + student.id, 5, 3600),
      "Please contact the council directly or retry in an hour.",
      429,
    );
    await mail(to, "Privacy request", kind + "\nAccount: " + student.email + "\nActivity: " + scope);
    return "/privacy?queued=1";
  }
  if (action === "profile") {
    check(!fields.name?.includes("@"), "Enter your name without an email address.", 400);
    if (isKnit(student.email)) {
      check(currentStudent(student), "Sign in again to verify your identity.");
      await rows(sql`update students set name=${text(100).parse(fields.name)} where id=${student.id}`);
      return "/dashboard?ok=1";
    }
    const roll = text(32).parse(fields.roll).toUpperCase();
    check(rollPattern().test(roll), "Enter a valid institute roll number.", 400);
    const branch = z.enum(branches(await settings())).parse(fields.branch);
    const year = z.enum(years).parse(fields.year);

    await lock("roll:" + roll);
    if (student.roll && student.roll !== roll) {
      check(
        !(await one(
          sql`select r.id from records r join records e on e.id=r.parent where r.kind='attendance' and r.owner=${student.id} and e.d->>'ends'>${local()}`,
        )),
        "Cancel active registrations before changing your roll number.",
        400,
      );
    }
    await rows(
      sql`update students set name=${text(100).parse(fields.name)},branch=${branch},year=${Number(year)},roll=${roll} where id=${student.id}`,
    );
  } else {
    check(student.roll && student.name, "Complete your profile first.", 400);
    if (action === "squad") {
      await squad(key, parts[2], fields, student, form);
      return "/dashboard?ok=1";
    }
    if (action === "pitch") {
      await lock("pitch:" + student.id);
      const previous = key ? await get("pitches", id.parse(key), true) : undefined;
      if (key)
        check(
          previous && previous.owner === student.id && parts[2] === String(previous.revision),
          "Reload your submissions.",
          409,
        );
      if (previous && parts[3] === "withdraw") {
        check(
          ["Submitted", "Under review", "Changes requested", "Shortlisted"].includes(previous.d.status),
        );
        await update(previous, { ...previous.d, status: "Withdrawn" });
        return "/dashboard?ok=1";
      }
      check(
        !previous || ["Changes requested", "Submitted"].includes(previous.d.status),
        "Editing is closed.",
        409,
      );
      const title = text(100).parse(fields.title);
      const active = await list(
        "pitches",
        sql`owner=${student.id} and d->>'status' not in ('Withdrawn','Declined','Referred to IISF')`,
      );
      check(previous || active.length < 5, "Limit of five active submissions.", 400);
      check(
        !active.some((x) => x.id !== key && x.d.title.toLowerCase() === title.toLowerCase()),
        "You already submitted this startup.",
        409,
      );
      const deck = (fields.deck || "").trim();
      check(
        !deck || (deck.length <= 1000 && z.url({ protocol: /^https$/ }).safeParse(deck).success),
        "Use an HTTPS deck link.",
        400,
      );
      const data = {
        ...snapshot(student),
        title,
        deck,
        stage: z.enum(["Idea", "Prototype", "Pilot", "Revenue"]).parse(fields.stage),
        problem: text(1500).parse(fields.problem),
        solution: text(1500).parse(fields.solution),
        audience: text(300).parse(fields.audience),
        team: text(500).parse(fields.team),
        support: text(600).parse(fields.support),
        referral: fields.referral === "yes" ? "yes" : "",
        status: "Submitted",
        internal: previous?.d.internal || "",
        note: previous?.d.note || "",
      };
      if (previous) await update(previous, data);
      else await add("pitches", data, student.id);
      await mail(
        (await settings()).contact.email,
        "Startup submission",
        "A private pitch is ready for review in the council panel.",
      );
      return "/dashboard?ok=1";
    }
    if (action === "apply") await apply(parts, fields, student);
    else if (action === "withdraw") {
      await lock("rounds");
      const item = await get("applications", id.parse(key), true);
      check(
        item?.owner === student.id &&
          item.d.status !== "Withdrawn" &&
          state((await get("rounds", item.parent!, true))!) === "Open",
      );
      await update(item, { ...item.d, status: "Withdrawn" });
    } else if (action === "register") await register(key, student, form);
    else if (action === "cancel") await cancel(key, student);
    else if (action === "request") {
      const mentor = await get("mentors", id.parse(key), true);
      const slot = datetime.parse(fields.slot);
      check(
        mentor && visible(mentor) && slot > local(),
        "Choose a future slot for a listed mentor.",
        400,
      );
      await reserveSlot(mentor.id, slot);
      const open = await list(
        "requests",
        sql`owner=${student.id} and (d->>'status'='Requested' or (d->>'status' in ('Accepted','Rescheduled') and d->>'slot'>${local()}))`,
      );
      check(open.length < 2, "You already have two open requests.", 400);
      await add(
        "requests",
        {
          ...snapshot(student),
          topic: text(300).parse(fields.topic),
          title: mentor.d.name,
          slot,
          status: "Requested",
        },
        student.id,
        key,
      );
      await mail(student.email, "Mentor request received", mentor.d.name + " · " + ist(slot));
      await mail(
        (await settings()).contact.email,
        "New mentor request",
        "A mentor request is waiting for review.",
      );
    } else if (
      ["listing", "unlist", "block", "report", "connect", "accept", "decline"].includes(action)
    ) {
      await community(action, key, fields, student);
      if (!["listing", "unlist"].includes(action)) return "/connect?ok=1";
    } else check(false);
  }
  return "/dashboard?ok=1";
}

// Expose contact information only after acceptance and filter graduates on read.
export async function connections(student: Student) {
  const actor = currentStudent(student);
  check(actor && !actor.alumni, alumniMessage);
  const candidates = await rows<
    Item & { student: Student; name: string; relation: string; fromid: string; contact: string | null }
  >(sql`
 select r.*,to_jsonb(s) student,s.name,c.d->>'status' relation,c.owner fromid,
 case when c.d->>'status'='Accepted' and exists(select 1 from records me where me.kind='profiles' and me.owner=${student.id} and me.d->>'published'='yes') then s.email end contact
 from records r join students s on s.id=r.owner
 left join records c on c.kind='connections' and ((c.owner=${student.id} and c.peer=r.owner) or (c.peer=${student.id} and c.owner=r.owner))
 where r.kind='profiles' and not s.suspended and r.d->>'published'='yes' and r.owner<>${student.id}
 and not exists(select 1 from records b where b.kind='blocks' and ((b.owner=${student.id} and b.peer=r.owner) or (b.peer=${student.id} and b.owner=r.owner)))
 order by c.created desc nulls last,r.pos`);
  return candidates.flatMap(({ student, ...listing }) => {
    const member = currentStudent(student);
    return member && !member.alumni ? [{ ...listing, branch: member.branch, year: member.year }] : [];
  });
}

// Called inside the signed form transaction. All roster changes lock the same event.
async function squad(key: string, action: string, fields: Data, u: Student, form: FormData) {
  const e = await get("events", id.parse(key), true);
  check(e?.d.teamSize && e.d.mode === "Internal", "This is not a team event.", 400);
  const size = Number(e.d.teamSize);
  const members = await list("rosters", sql`parent=${key}`);
  const mine = members.find((m) => m.owner === u.id);
  if (action === "leave") {
    check(mine && fields.membership === mine.id, "Reload your dashboard.", 409);
    if (mine.d.role === "Captain") {
      await rows(
        sql`delete from records where parent=${key} and kind='rosters' and d->>'code'=${mine.d.code}`,
      );
    } else await rows(sql`delete from records where id=${mine.id}`);
    return;
  }
  check(registrationOpen(e.d), "Registration is closed.", 409);
  const tickets = await list("attendance", sql`parent=${key}`);
  check(!mine && !tickets.some((t) => t.owner === u.id), "You already belong to a team.", 409);
  check(tickets.length + size <= Number(e.d.capacity), "No complete team slots remain.", 409);
  const person = snapshot(u);
  if (action === "create") {
    const team = text(60).parse(fields.team);
    check(
      ![...members, ...tickets].some((m) => m.d.team?.toLowerCase() === team.toLowerCase()),
      "Team name already taken.",
      409,
    );
    const code = token().slice(0, 12);
    const response = await responseFor(e.d, form);
    const captain = await add("rosters", { team, code, role: "Captain", name: person.name, ...response.data }, u.id, key);
    await savePresentation(captain.id, response.deck);
    return;
  }
  check(action === "join");
  const code = text(12, 12).parse(fields.code);
  const group = members.filter((m) => m.d.code === code);
  const captain = group.find((m) => m.d.role === "Captain");
  check(captain && group.length < size, "Invalid invite or team already complete.", 400);
  const team = captain.d.team;
  const response = await responseFor(e.d, form, true);
  const joined = await add("rosters", { team, code, role: "Member", name: person.name, ...response.data }, u.id, key);
  await savePresentation(joined.id, response.deck);
  group.push(joined);
  const leader = await one<Student>(sql`select email from students where id=${captain.owner}`);
  if (leader) await mail(leader.email, "New teammate",
    person.name + " joined " + team + " for " + e.d.title + " (" + group.length + "/" + size + ").\n" +
    (group.length === size ? "Your team is confirmed." : "Seats are reserved only once the team is complete.") +
    "\n" + origin() + "/dashboard");
  if (group.length !== size) return;
  for (const m of group) {
    const student = await one<Student>(sql`select * from students where id=${m.owner}`);
    check(student, "A member is no longer eligible.", 409);
    const entry = await add(
      "attendance",
      {
        ...snapshot(student),
        ...(m.d.answers ? { answers: m.d.answers } : {}),
        ...(m.d.presentation ? { presentation: m.d.presentation } : {}),
        title: e.d.title,
        team,
        role: m.d.role,
        status: "Confirmed",
        ticket: token(),
      },
      m.owner,
      key,
    );
    if (m.d.presentation)
      await rows(sql`update registration_decks set record_id=${entry.id} where record_id=${m.id}`);
    await confirmSeat(entry, e, group.map(m => m.d.name));
  }
  await rows(sql`delete from records where parent=${key} and kind='rosters' and d->>'code'=${code}`);
}
