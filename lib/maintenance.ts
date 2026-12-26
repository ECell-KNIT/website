import { databaseMedia } from "./provider";
import { z } from "zod";
import { readFile, readdir, lstat, rm, mkdir, access } from "node:fs/promises";
import { join } from "node:path";
import { rows, sql, atomic, lock, add, one, update } from "./db";
import { promote } from "./manage";
import { origin, check, local, open, limit } from "./core";
import { root, filename, photo } from "./media";
export async function purge(days = 180, dry = false) {
  z.number().int().positive().max(36500).parse(days);
  return atomic(async () => {
    await lock("rounds");
    const t = local();
    const query = sql`(kind in ('applications','ideas') or (kind='pitches' and d->>'status' in ('Declined','Withdrawn','Referred to IISF'))) and created<now()-${days}*interval '1 day' and not exists (select id from records p where p.id=r.parent and p.kind='rounds' and p.d->>'state'='Active' and p.d->>'starts'<=${t} and p.d->>'ends'>${t})`;
    // Remove custom responses and files, preserving tickets, attendance and certificates.
    const expired = sql`r.kind in ('attendance','rosters') and (r.d ? 'answers' or r.d ? 'presentation')
      and exists (select 1 from records e where e.id=r.parent and e.kind='events'
        and (e.d->>'ends')::timestamp < (now() at time zone 'Asia/Kolkata') - ${days}*interval '1 day')`;
    const submissions = await rows(dry ? sql`select r.id from records r where ${expired}` :
      sql`with cleared as (
        update records r set d=d-'answers'-'presentation',revision=revision+1 where ${expired} returning id
      ), removed as (delete from registration_decks where record_id in (select id from cleared))
      select id from cleared`);
    return submissions.length + (
      await rows(
        dry
          ? sql`select id from records r where ${query}`
          : sql`delete from records r where ${query} returning id`,
      )
    ).length;
  });
}
export async function cleanup(dry = false, repair = false) {
  return atomic(async () => {
    await lock("files");
    if (databaseMedia()) {
      check(!repair, "Filesystem thumbnail repair is unavailable for database media.");
      const unused = sql`not exists (select 1 from records r where m.name in (r.d->>'photo',r.d->>'thumb',r.d->>'pdf',r.d->>'pendingPdf',r.d->>'certificateTemplate'))`;
      return (
        await rows(
          dry
            ? sql`select name from media_files m where ${unused}`
            : sql`delete from media_files m where ${unused} returning name`,
        )
      ).length;
    }
    await mkdir(root(), { recursive: true });
    check(!(await lstat(root())).isSymbolicLink());
    const names = new Set<string>();
    let n = 0;
    for (const i of await rows(
      sql`select * from records where d ?| array['photo','thumb','pdf','certificateTemplate'] for update`,
    )) {
      if (
        repair &&
        i.d.photo &&
        filename.test(i.d.photo) &&
        (!i.d.thumb ||
          !(await access(join(root(), i.d.thumb)).then(
            () => true,
            () => false,
          )))
      ) {
        const data = await photo(
          await readFile(join(root(), i.d.photo)),
          ["people", "mentors"].includes(i.kind),
        );
        await update(i, { ...i.d, ...data });
        n++;
      }
      for (const k of ["photo", "thumb", "pdf", "certificateTemplate"]) if (i.d[k]) names.add(i.d[k]);
    }
    if (!repair)
      for (const f of await readdir(root())) {
        const path = join(root(), f);
        if (filename.test(f) && !names.has(f) && (await lstat(path)).isFile()) {
          n++;
          if (!dry) await rm(path);
        }
      }
    return n;
  });
}
export async function sweep() {
  await rows(
    sql`delete from consent_events where recorded_at<now()-${limit("RETENTION_DAYS", 180)}*interval '1 day'`,
  );
  for (const table of ["buckets", "sessions", "challenges", "receipts"])
    await rows(sql`delete from ${sql.identifier(table)} where expires<now()`);
  await rows(
    sql`delete from jobs where state in ('Failed','Skipped','Sent') and created<now()-interval '30 days'`,
  );
  await rows(sql`delete from subscribers where not confirmed and created<now()-interval '48 hours'`);
}
export async function demo(force = false) {
  const localHosts = ["localhost", "127.0.0.1", "[::1]"];
  check(
    force ||
      [origin(), process.env.DATABASE_URL!].every((x) => localHosts.includes(new URL(x).hostname)),
    "Non-local host. Refusing demo without --force.",
  );
  return atomic(async () => {
    await lock("rounds");
    if (await one(sql`select id from records limit 1`)) return;
    const t = Date.now(),
      day = 86400000,
      published = "yes";
    await add("announcements", {
      text: "[DEMO] Preview only. All listed activities are fictional.",
      state: "Live",
      starts: "",
      ends: "",
    });
    await add("people", {
      group: "Professor in charge",
      name: "[DEMO] Professor Sample",
      post: "Professor in charge",
      published,
    });
    await add("faqs", {
      question: "[DEMO] Can I suggest a workshop?",
      answer: "Try the Idea Notebook with fictional information.",
      published,
    });
    await add("events", {
      title: "[DEMO] First pitch workshop",
      slug: "demo-workshop",
      description: "Fictional preview only.",
      venue: "Demo Hall",
      starts: local(t + day),
      ends: local(t + 2 * day),
      mode: "Internal",
      capacity: "1",
      published,
    });
    await add("rounds", {
      title: "[DEMO] Council preview",
      state: "Active",
      notice: "Do not submit real information.",
      starts: local(t - day),
      ends: local(t + day),
      roles: '["Design","Events"]',
      questions: "[]",
    });
  });
}
export async function deleteStudent(address: string, dry: boolean) {
  return atomic(async () => {
    // A worker may already hold a decrypted letter outside its claim transaction.
    if (!dry)
      check(
        await one(sql`select 1 where pg_try_advisory_xact_lock(948111)`),
        "Stop the app and mail worker before deleting a student.",
      );
    const student = await one(sql`select id from students where email=${address} for update`);
    const id = student?.id ?? null;
    const related = sql`owner=${id} or peer=${id} or
      (kind='ideas' and owner is null and d->>'email'=${address})`;
    const records = await rows(sql`select id from records where ${related}`);
    const events = await rows(sql`select e.id from records e join records r on r.parent=e.id
      where r.kind='attendance' and r.owner=${id} and r.d->>'status'='Confirmed'
      and e.kind='events' and e.d->>'starts'>${local()} order by e.id for update of e`);
    const mailIds: string[] = [];
    for (const job of await rows<{ id: string; payload: string }>(
      sql`select id,payload from jobs where payload is not null`,
    )) {
      if (JSON.parse(open(job.payload)).to.toLowerCase() === address) mailIds.push(job.id);
    }
    const counts = {
      students: student ? 1 : 0,
      records: records.length,
      jobs: mailIds.length,
      sessions: (await rows(sql`select token from sessions where student=${id}`)).length,
      challenges: (await rows(sql`select token from challenges where email=${address}`)).length,
      subscribers: (await rows(sql`select id from subscribers where email=${address}`)).length,
      otherIdeaContacts: (
        await rows(
          sql`select id from records where kind='ideas' and owner is not null and owner is distinct from ${id} and d->>'email'=${address}`,
        )
      ).length,
      futureSeats: events.length,
    };
    if (dry) return counts;
    await rows(
      sql`delete from records m where m.kind='rosters' and exists (select 1 from records c where c.kind='rosters' and c.parent=m.parent and c.owner=${id} and c.d->>'role'='Captain' and c.d->>'code'=m.d->>'code')`,
    );
    await rows(sql`delete from records where ${related}`);
    // Another student's idea may list this optional contact address.
    await rows(
      sql`update records set d=d||'{"email":""}'::jsonb, revision=revision+1 where kind='ideas' and d->>'email'=${address} returning kind,d`,
    );
    await rows(sql`delete from challenges where email=${address}`);
    await rows(sql`delete from subscribers where email=${address}`);
    for (const job of mailIds) await rows(sql`delete from jobs where id=${job}`);
    await rows(sql`delete from students where id=${id}`); // Sessions cascade.
    for (const e of events) await promote(e.id);
    return counts;
  });
}
