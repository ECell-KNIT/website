import { list, sql } from "../../lib/db";
import { origin, local, moment } from "../../lib/core";
export const dynamic = "force-dynamic";
const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export async function GET() {
  const posts = await list("posts", sql`d->>'published'='yes' and d->>'starts'<=${local()}`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>E-Cell KNIT</title><link>${origin()}/blog</link><description>Founder stories</description>${posts
      .sort((a, b) => b.d.starts.localeCompare(a.d.starts))
      .map(
        ({ d }) =>
          `<item><title>${xml(d.title)}</title><guid>${origin()}/blog/${d.slug}</guid><link>${origin()}/blog/${d.slug}</link><description>${xml(d.body)}</description><pubDate>${moment(d.starts).toUTCString()}</pubDate></item>`,
      )
      .join("")}</channel></rss>`,
    { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } },
  );
}
