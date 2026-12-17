import { z } from "zod";
import { id, sign, same } from "../../lib/core";
import { sql, one, rows, atomic } from "../../lib/db";
import { attempt } from "../../lib/auth";
// Mail client one-click POST. No browser session is accepted as authority.
export async function POST(req: Request) {
  try {
    const q = new URL(req.url).searchParams,
      sub = id.parse(q.get("id"));
    const proof = z.string().length(43).parse(q.get("proof"));
    if (!(await attempt("unsubscribe:" + req.headers.get("x-visitor"), 300)))
      return new Response(null, { status: 429 });
    z.literal("One-Click").parse((await req.formData()).get("List-Unsubscribe"));
    return await atomic(async () => {
      const s = await one<{ secret: string }>(
        sql`select secret from subscribers where id=${sub} for update`,
      );
      if (s && !same(proof, sign("unsubscribe:" + s.secret))) return new Response(null, { status: 403 });
      if (s) await rows(sql`delete from subscribers where id=${sub}`);
      return new Response(null, { status: 204 });
    });
  } catch {
    return new Response(null, { status: 400 });
  }
}
