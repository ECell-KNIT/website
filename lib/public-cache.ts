import { settings } from "./catalog";
import { local } from "./core";
import { type Item, list, one, sql } from "./db";

// The allowlist bounds the cache and excludes detail pages, previews, sessions and forms.
const sections: Record<string, string[]> = {
  "/": ["faqs"],
  "/team": ["people"],
  "/alumni": ["people"],
  "/startups": ["startups", "people"],
  "/events": ["events"],
  "/resources": ["categories", "resources"],
  "/blog": ["posts"],
};
type Entry = {
  revision: string;
  expires: number;
  minute: string;
  site: Awaited<ReturnType<typeof settings>>;
  lists: Record<string, Item[]>;
};
const cache = new Map<string, Entry>();

// A small revision read catches edits from another process as well as the local council.
// Never serve stale data on database errors. Timed posts also expire on the minute.
export async function publicPage(path: string, hasSession: boolean) {
  if (hasSession || !Object.hasOwn(sections, path)) return;
  const { revision } = (await one<{ revision: string }>(sql`select revision from public_revision`))!;
  const now = Date.now();
  const minute = path === "/blog" ? local(now) : "";
  const saved = cache.get(path);
  if (saved && saved.revision === revision && saved.expires > now && saved.minute === minute)
    return saved;
  const lists: Record<string, Item[]> = {};
  for (const kind of sections[path]) {
    const visible =
      kind === "posts"
        ? sql`d->>'starts'<=${minute}`
        : kind === "resources"
          ? sql`parent in (select id from records where kind='categories' and d->>'published'='yes')`
          : sql`true`;
    lists[kind] = await list(kind, sql`d->>'published'='yes' and ${visible}`);
  }
  if (lists.events) lists.events.sort((left, right) => left.d.starts.localeCompare(right.d.starts));
  const entry = { revision, expires: now + 45000, minute, site: await settings(), lists };
  cache.set(path, entry);
  return entry;
}
