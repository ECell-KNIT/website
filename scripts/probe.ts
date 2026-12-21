import { appReady, workerReady } from "../lib/probe";
const mode = process.argv[2];
try {
  const ok =
    mode === "app"
      ? await appReady(process.env.ORIGIN!, Number(process.env.PORT || 3000))
      : mode === "worker" && (await workerReady(process.env.WORKER_HEARTBEAT!));
  process.exitCode = ok ? 0 : 1;
} catch {
  process.exitCode = 1;
}
