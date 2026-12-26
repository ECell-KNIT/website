import { sql, rows, one, type Data, type Item } from "./db";
import { local, text } from "./core";
import { ordered } from "./catalog";

// Match catalog.state using the same IST minute throughout this page.
function statusFor(kind: string, now: string) {
  if (kind === "resources")
    return sql`case when d ? 'pendingPdf' then 'Awaiting PDF scan' when d ? 'rejectedPdf' then 'PDF rejected' when d->>'published'='yes' then 'Published' else 'Draft' end`;
  if (kind === "rounds")
    return sql`case when d->>'state'<>'Active' then d->>'state' when d->>'starts'>${now} then 'Scheduled' when d->>'ends'<=${now} then 'Closed' else 'Open' end`;
  if (kind === "announcements")
    return sql`case when d->>'state'='Draft' then 'Draft' when d->>'starts'>${now} then 'Scheduled' when nullif(d->>'ends','')<=${now} then 'Expired' else 'Live' end`;
  if (kind === "events")
    return sql`case when (d->>'published') is distinct from 'yes' then 'Draft' when d->>'starts'>=${now} then 'Upcoming' when d->>'ends'<=${now} then 'Past' else 'In progress' end`;
  if (kind === "posts")
    return sql`case when (d->>'published') is distinct from 'yes' then 'Draft' when d->>'starts'>${now} then 'Scheduled' else 'Published' end`;
  return sql`coalesce(nullif(d->>'status',''),case when d->>'published'='yes' then 'Published' else 'Draft' end)`;
}

function predicate(kind: string, f: Data, status = statusFor(kind, local())) {
  const search = text(100, 0).parse(f.q || "");
  const clauses = [sql`kind=${kind}`];
  if (f.parent) clauses.push(sql`parent::text=${f.parent}`);
  if (f.status) clauses.push(sql`(${status})=${f.status}`);
  if (f.role) clauses.push(sql`d->>'role'=${f.role}`);
  if (f.group) clauses.push(sql`d->>'group'=${f.group}`);
  if (f.date)
    clauses.push(
      sql`starts_with(to_char(created at time zone 'Asia/Kolkata','YYYY-MM-DD"T"HH24:MI'),${f.date})`,
    );
  if (search)
    clauses.push(
      sql`exists(select 1 from jsonb_each_text(d) field where not (records.kind='attendance' and field.key='answers') and field.key not in ('ticket','tracking','photo','thumb','pdf') and strpos(lower(field.value),lower(${search}))>0)`,
    );
  return sql.join(clauses, sql` and `);
}

export function exportRows(kind: string, f: Data, selected: string[]) {
  const selection = selected.length
    ? sql`and id in (${sql.join(
        selected.map((x) => sql`${x}`),
        sql`,`,
      )})`
    : sql``;
  return rows(sql`select * from records where ${predicate(kind, f)} ${selection} order by pos,id`);
}

export async function adminPage(kind: string, f: Data, canOrder: boolean) {
  const status = statusFor(kind, local());
  const where = predicate(kind, f, status);
  const summary = await one<{ total: number; matched: number; statuses: string[]; roles: string[] }>(sql`
 select count(*)::int total, (count(*) filter(where ${where}))::int matched,
 array_agg(distinct ${status}) statuses,
 ${kind === "applications" ? sql`array_agg(distinct d->>'role') filter(where d->>'role' is not null)` : sql`null`} roles
 from records where kind=${kind}`);
  const total = summary!.matched;
  const order = ordered.includes(kind) && canOrder && total > 1 && total === summary!.total;
  const pageSize = order ? total : 60;
  const page = Math.min(
    Math.max(1, Number.parseInt(f.page, 10) || 1),
    Math.max(1, Math.ceil(total / pageSize)),
  );
  const sort = ordered.includes(kind) ? sql`pos,id` : sql`pos desc,id desc`;
  const items = await rows<Item>(
    sql`select * from records where ${where} order by ${sort} limit ${pageSize} offset ${(page - 1) * pageSize}`,
  );
  const unissued =
    kind === "attendance" && f.parent
      ? await one<{ id: string; revision: number }>(
          sql`select id,revision from records where ${where} and d->>'status'='Attended' and coalesce(d->>'certificate','')='' order by pos desc,id desc limit 1`,
        )
      : undefined;
  return {
    items,
    total,
    page,
    pageSize,
    order,
    unissued,
    statuses: summary!.statuses ?? [],
    roles: summary!.roles ?? [],
  };
}
