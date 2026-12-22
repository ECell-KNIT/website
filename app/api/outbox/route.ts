import { same } from "../../../lib/core";
import { functionsMode, mailEnabled } from "../../../lib/provider";
import { drain } from "../../../lib/delivery";
import { logFailure } from "../../../lib/log";
export const maxDuration = 60;
export async function POST(req: Request) {
  const secret = process.env.OUTBOX_SECRET;
  const result = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (
    !functionsMode() ||
    !secret ||
    secret.length < 32 ||
    !same(req.headers.get("authorization") || "", "Bearer " + secret)
  )
    return result(404);
  if (!mailEnabled()) return result(503);
  try {
    await drain(25);
    return result(204);
  } catch {
    logFailure("worker_cycle_failed");
    return result(503);
  }
}
