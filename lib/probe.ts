import { request } from "node:http";
import { stat } from "node:fs/promises";

export async function workerReady(path: string, now = Date.now()) {
  const file = await stat(path).catch(() => null);
  return !!file?.isFile() && now >= file.mtimeMs && now - file.mtimeMs < 90000;
}

// Connect locally, even if the configured public origin requires TLS at Caddy.
export function appReady(origin: string, port: number) {
  const host = new URL(origin).host;
  return new Promise<boolean>((resolve) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/healthz",
        headers: { Host: host },
        signal: AbortSignal.timeout(5000),
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
          if (body.length > 16) res.destroy();
        });
        res.on("end", () => resolve(res.statusCode === 200 && body === "ok"));
        res.on("error", () => resolve(false));
        res.on("close", () => resolve(false));
      },
    );
    req.on("error", () => resolve(false));
    req.end();
  });
}
