import { NextResponse, type NextRequest } from "next/server";
import { isIP } from "node:net";
import { config as validate, policies, cookie } from "./lib/security";
import { functionsMode } from "./lib/provider";
import { origin, sign, token } from "./lib/core";

// Self-hosted server.ts already enforces these rules.
export function proxy(req: NextRequest) {
  if (!functionsMode()) return NextResponse.next();
  const path = req.nextUrl.pathname;
  try {
    validate();
  } catch {
    return new NextResponse("Service not configured", { status: 503 });
  }
  const base = new URL(origin());
  const security = policies(path, base.protocol === "https:");
  const deny = (status: number) =>
    new NextResponse(null, {
      status,
      headers: { ...security, "Cache-Control": "private, no-store" },
    });
  if (
    req.headers.get("host") !== base.host ||
    (process.env.VERCEL === "1" && base.protocol !== "https:")
  )
    return deny(403);
  if (!["GET", "HEAD", "POST"].includes(req.method)) return deny(405);
  if (req.method === "POST") {
    if (!["/submit", "/unsubscribe", "/api/outbox", "/api/pdf-scan"].includes(path)) return deny(405);
    const length = req.headers.get("content-length");
    if (path !== "/api/outbox" && (!length || !/^\d+$/.test(length) || Number(length) > 4400000))
      return deny(413);
  }
  const headers = new Headers(req.headers);
  const ip =
    process.env.VERCEL === "1" ? req.headers.get("x-vercel-forwarded-for")?.trim() : "127.0.0.1";
  headers.set("x-visitor", sign("ip:" + (ip && isIP(ip) ? ip : "unknown")));
  headers.set("content-security-policy", security["Content-Security-Policy"]);
  const asset = path.startsWith("/_next/") || /\.[a-z0-9]+$/i.test(path);
  const seed =
    !asset &&
    req.method === "GET" &&
    !["/healthz", "/api/outbox", "/api/pdf-scan"].includes(path) &&
    !/^[\w-]{43}$/.test(req.cookies.get("seed")?.value ?? "")
      ? token()
      : "";
  if (seed) {
    req.cookies.set("seed", seed);
    headers.set("cookie", req.cookies.toString());
  }
  const res = NextResponse.next({ request: { headers } });
  for (const [name, value] of Object.entries(security)) res.headers.set(name, value);
  if (!asset || path.startsWith("/download/")) res.headers.set("Cache-Control", "private, no-store");
  if (seed) res.headers.append("Set-Cookie", cookie("seed", seed));
  return res;
}
