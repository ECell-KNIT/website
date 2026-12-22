// Exercise the actual Next.js production handler on loopback, without seeding data.
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { setTimeout as pause } from "node:timers/promises";

const env = parseEnv(readFileSync(".env.local","utf8"));
const origin = "http://127.0.0.1:3197";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3197"], {
  stdio: ["ignore","pipe","inherit"],
  env: { ...process.env, DATABASE_URL: env.DATABASE_URL, ORIGIN: origin, LOCAL_HTTP: "1",
    KNIT_FUNCTIONS: "1", SECRET_KEY: randomBytes(48).toString("hex"), NEXT_TELEMETRY_DISABLED: "1" }
});
let ready = false;
server.stdout.on("data", chunk => {
  if (/ready in/i.test(chunk.toString())) ready = true;
});
try {
  for (let i = 0; i < 100 && !ready && server.exitCode === null; i++) await pause(200);
  if (!ready || server.exitCode !== null) throw Error("Next.js failed to start on port 3197");
  const response = await fetch(origin + "/healthz", { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (response.status !== 200 || await response.text() !== "ok") throw Error("Database health check failed");
  console.log("Next.js GET /healthz -> 200 ok");
} finally {
  server.kill();
}
