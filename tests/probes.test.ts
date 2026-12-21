import { createServer } from "node:http";
import { mkdtemp, rm, writeFile, stat, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { it, expect } from "vitest";
import { appReady, workerReady } from "../lib/probe";

it("checks the canonical host, response body and HTTP status", async () => {
  let status = 200,
    body = "ok";
  const server = createServer((req, res) => {
    if (req.headers.host !== "campus.example" || req.url !== "/healthz") return res.writeHead(403).end();
    res.writeHead(status).end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const port = (server.address() as { port: number }).port;
    const check = () => appReady("https://campus.example", port);
    expect(await check()).toBe(true);
    status = 503;
    expect(await check()).toBe(false);
    status = 200;
    body = "unavailable";
    expect(await check()).toBe(false);
  } finally {
    server.close();
  }
});

it("rejects missing, stale and future worker heartbeats", async () => {
  const dir = await mkdtemp(join(tmpdir(), "knit-beat-"));
  try {
    const path = join(dir, "heartbeat");
    expect(await workerReady(path)).toBe(false);
    await writeFile(path, "ok");
    const t = (await stat(path)).mtimeMs;
    expect(await workerReady(path, t + 10000)).toBe(true);
    expect(await workerReady(path, t + 90000)).toBe(false);
    expect(await workerReady(path, t - 100)).toBe(false);
  } finally {
    await rm(dir, { recursive: true });
  }
});

it.runIf(process.platform === "linux")("detects failed, stalled and missed nightly jobs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "knit-night-"));
  const file = join(dir, ".nightly-state");
  const check = () =>
    spawnSync("sh", ["nightly.sh", "--health"], { env: { ...process.env, BACKUP_DIR: dir } }).status;
  try {
    expect(check()).not.toBe(0);
    await writeFile(file, "failed");
    expect(check()).not.toBe(0);
    await writeFile(file, "running");
    await utimes(file, 1, 1);
    expect(check()).not.toBe(0);
    await writeFile(file, "success");
    expect(check()).toBe(0);
    await utimes(file, 1, 1);
    expect(check()).not.toBe(0);
  } finally {
    await rm(dir, { recursive: true });
  }
});
