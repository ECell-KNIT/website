import { mailEnabled } from "./provider";
import { rows, sql } from "./db";
import { seal, origin, sign } from "./core";
export type Letter = {
  to: string;
  subject: string;
  body: string;
  ticket?: string;
  subscriber?: string;
  unsubscribe?: string;
  adminEmailChallenge?: { session: string; proof: string };
};
export async function mail(
  to: string,
  subject: string,
  body: string,
  extra: Partial<Pick<Letter, "ticket" | "subscriber" | "unsubscribe" | "adminEmailChallenge">> = {},
) {
  if (!mailEnabled() || !to) return;
  const payload = seal(JSON.stringify({ to, subject: "E-Cell KNIT | " + subject, body, ...extra }));
  await rows(
    sql`insert into jobs(category,payload) values(${extra.subscriber ? "Newsletter" : subject},${payload})`,
  );
}

// A transaction-scoped cursor fixes the recipient set without loading the whole list.
type Subscriber = { id: string; email: string; secret: string };
export async function queueBroadcast(story: string, remove: (s: Subscriber) => string) {
  await rows(
    sql`declare knit_subscribers no scroll cursor for select id,email,secret from subscribers where confirmed order by id`,
  );
  for (;;) {
    const batch = await rows<Subscriber>(sql`fetch forward 100 from knit_subscribers`);
    if (!batch.length) break;
    const values = batch.map((s) => {
      const letter: Letter = {
        to: s.email,
        subject: "E-Cell KNIT | Founder stories",
        body: story + "\n\nUnsubscribe: " + remove(s),
        subscriber: s.id,
        unsubscribe: origin() + "/unsubscribe?id=" + s.id + "&proof=" + sign("unsubscribe:" + s.secret),
      };
      return sql`('Newsletter',${seal(JSON.stringify(letter))})`;
    });
    await rows(sql`insert into jobs(category,payload) values ${sql.join(values, sql`,`)}`);
  }
  await rows(sql`close knit_subscribers`);
}
