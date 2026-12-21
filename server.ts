import {logFailure} from "./lib/log";
import { readdirSync } from "node:fs";
import next from "next";
import { createServer } from "node:http";
import { config, policies, cookie, address } from "./lib/security";
import { origin, token, sign } from "./lib/core";
import { pool } from "./lib/db";

config();

const dev = process.argv.includes("--dev"),
  port = Number(process.env.PORT || 3000),
  hostname = process.env.BIND || "127.0.0.1";

const app = next({ dev, hostname, port, webpack: true }),
  handle = app.getRequestHandler();

await app.prepare();

const guard = await pool.connect();
await guard.query("select pg_advisory_lock_shared(948111)");
guard.on("error", () => {logFailure("guard_lost");process.exit(1)});

const base = new URL(origin());

const assets = new Set(
  readdirSync("public", { withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => "/" + f.name),
);

createServer(async (req, res) => {
  const path = req.url?.split("?")[0] || "/",
    headers = policies(path, base.protocol === "https:");

  if (
    dev &&
    base.protocol === "http:" &&
    ["127.0.0.1", "localhost", "::1"].includes(hostname)
  ) {
    headers["Content-Security-Policy"] = headers["Content-Security-Policy"]
      .replace("script-src 'self'", "script-src 'self' 'unsafe-eval'")
      .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'");
  }

  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);

  res.setHeader("Cache-Control", "private, no-store");

  if (req.headers.host !== base.host) {
    res.writeHead(403).end("Access denied");
    return;
  }

  if (
    !["HEAD", "GET", "POST"].includes(req.method || "") ||
    (req.method === "POST" && !["/submit", "/unsubscribe"].includes(path))
  ) {
    res.writeHead(405).end();
    return;
  }

  if (
    req.method === "POST" &&
    (!req.headers["content-length"] ||
      Number(req.headers["content-length"]) > 6291456)
  ) {
    res.writeHead(413).end("Choose files below 6 MB total.");
    return;
  }

  req.headers["x-visitor"] = sign(
    "ip:" + address(req.headers, req.socket.remoteAddress || "local"),
  );

  req.headers["content-security-policy"] = headers["Content-Security-Policy"];

  delete req.headers["x-middleware-subrequest"];
  delete req.headers["x-middleware-override-headers"];

  if (
    !req.headers.cookie?.match(/(?:^|; *)seed=[\w-]{43}(?:;|$)/) &&
    req.method === "GET" &&
    !/^\/(?:images|_next|healthz|.*\.[a-z0-9]+)(?:\/|$)/.test(path)
  ) {
    const seed = token();

    req.headers.cookie =
      (req.headers.cookie ? req.headers.cookie + "; " : "") + "seed=" + seed;

    res.setHeader("Set-Cookie", cookie("seed", seed));
  }

  // Next sets immutable caching for matched chunks. Media checks publication itself.
  if (
    path.startsWith("/_next/static/") ||
    /^\/images\/[a-f0-9]{32}\.webp$/.test(path)
  )
    res.removeHeader("Cache-Control");
  else if (assets.has(path))
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");

  try {
    await handle(req, res);
  } catch {
    logFailure("request_failed");
    if (!res.headersSent) res.writeHead(500);
    res.end("Something went wrong.");
  }
}).listen(port, hostname, () => console.log("E-Cell ready"));