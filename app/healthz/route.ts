import { logFailure } from "../../lib/log";
import { one, sql } from "../../lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await one(sql`select 1`);
    return new Response("ok", { headers: { "Cache-Control": "no-store" } });
  } catch {
    logFailure("health_failed");
    return new Response("unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
