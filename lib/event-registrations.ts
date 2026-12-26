import { type Item, type Data, rows, sql, one } from "./db";

export type RegistrationRow = Item & { accountEmail: string | null; accountRoll: string | null; accountBranch: string | null; accountYear: number | null };
export async function eventRegistrations(event: Item) {
  return rows<RegistrationRow>(sql`select r.*,s.email as "accountEmail",s.roll as "accountRoll",s.branch as "accountBranch",s.year as "accountYear"
    from records r left join students s on s.id=r.owner
    where r.parent=${event.id} and r.kind in ('attendance','rosters') order by r.pos,r.id`);
}
export function registrationData(row: RegistrationRow, event: Item): Data {
  const d = row.d;
  if (row.kind === "attendance") return { ...d };
  // Pending teams only have a captain/member snapshot. Identity comes from the account.
  return {
    name: d.name, email: row.accountEmail || "", roll: row.accountRoll || "",
    branch: row.accountBranch || "", year: row.accountYear ? String(row.accountYear) : "", team: d.team, role: d.role,
    title: event.d.title, status: "Pending team",
    ...(d.answers ? { answers: d.answers } : {}),
    ...(d.presentation ? { presentation: d.presentation } : {}),
  };
}
export function registrationGroups(items: RegistrationRow[]) {
  const groups = new Map<string, RegistrationRow[]>();
  for (const row of items) {
    const key = row.kind === "rosters" ? "pending:" + row.d.code
      : row.d.team ? "team:" + row.d.team : "individual:" + row.id;
    const existing = groups.get(key);
    if (existing) existing.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()];
}
export function registrationCounts(items: RegistrationRow[]) {
  const groups = registrationGroups(items);
  return {
    teams: groups.filter(g => g[0].kind === "attendance" && g[0].d.team).length,
    pending: groups.filter(g => g[0].kind === "rosters").length,
    confirmed: items.filter(r => r.kind === "attendance" && r.d.status === "Confirmed").length,
    attended: items.filter(r => r.kind === "attendance" && r.d.status === "Attended").length,
    waitlisted: items.filter(r => r.kind === "attendance" && r.d.status === "Waitlisted").length,
  };
}
export async function issuedCount(event: string) {
  return (await one<{ n: number }>(sql`select count(*)::int n from records
    where parent=${event} and kind='attendance' and d ? 'certificate'`))!.n;
}
