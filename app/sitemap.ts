import { local, origin } from "../lib/core";
import { names } from "../lib/public";
import { rows, sql } from "../lib/db";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const items = await rows(
    sql`select kind,d from records where kind in ('events','startups','posts') and d->>'published'='yes' and (kind<>'posts' or d->>'starts'<=${local()})`,
  );
  return [
    ...Object.keys(names),
    ...items.map((i) => "/" + (i.kind === "posts" ? "blog" : i.kind) + "/" + i.d.slug),
  ].map((p) => ({ url: origin() + p }));
}
