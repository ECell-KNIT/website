import { rows, sql } from "./db";
import { seal } from "./core";
export type Letter = {
  to: string;
  subject: string;
  body: string;
  ticket?: string;
  subscriber?: string;
  unsubscribe?: string;
};
export async function mail(
  to: string,
  subject: string,
  body: string,
  extra: Partial<Pick<Letter, "ticket" | "subscriber" | "unsubscribe">> = {},
) {
  if (!process.env.SMTP_HOST || !to) return;
  const payload = seal(JSON.stringify({ to, subject: "E-Cell KNIT | " + subject, body, ...extra }));
  await rows(
    sql`insert into jobs(category,payload) values(${extra.subscriber ? "Newsletter" : subject},${payload})`,
  );
}
