import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { writeFile, rename, mkdtemp, open, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { backup, unpack } from "../lib/backup.ts";
import { pool } from "../lib/db.ts";

async function digest(stream) {
  const hash = createHash("sha256");
  for await (const bytes of stream) hash.update(bytes);
  return hash.digest("hex");
}

async function transfer(args) {
  const proc = spawn("rclone", [...args, "--retries", "1", "--timeout", "2m"], {
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  });
  const done = new Promise((resolve, reject) => {
    proc.once("error", reject);
    proc.once("close", code => code === 0 ? resolve() : reject(new Error("rclone failed")));
  });
  const [hash] = await Promise.all([digest(proc.stdout), done]);
  return hash;
}

const remoteDir = "knitdrive-official:ECell-KNIT-Backups/backups/";
const run = promisify(execFile);

function expired(names, current, keep) {
  const files = names.filter(name => /^ecell-\d{8}T\d{9}Z\.knit$/.test(name)).sort().reverse();
  // Stop on duplicate Drive names, missing upload or a clock moving backwards.
  if (files[0] !== current || new Set(files).size !== files.length) {
    throw new Error("Unexpected archive listing");
  }
  return files.slice(keep);
}

async function retain(dir, current) {
  const local = (await readdir(dir, { withFileTypes: true }))
    .filter(entry => entry.isFile()).map(entry => entry.name);
  const { stdout } = await run("rclone", ["lsjson", remoteDir, "--files-only", "--max-depth", "1"],
    { windowsHide: true, timeout: 120000 });
  const cloud = JSON.parse(stdout).map(entry => entry.Path);
  const localOld = expired(local, current, 14);
  const cloudOld = expired(cloud, current, 30);
  const apply = process.env.DRIVE_BACKUP_RETENTION === "1";
  console.log(apply ? "Retention enabled" : "Retention preview",
    "local:", localOld.length, "remote:", cloudOld.length);
  if (!apply) return;
  for (const file of cloudOld) await transfer(["deletefile", remoteDir + file]);
  for (const file of localOld) await rm(join(dir, file));
}

let step = "configuration";
try {
  const mode = process.argv[2];
  const dir = process.env.BACKUP_DIR;
  if (!["--local", "--upload"].includes(mode) || !dir || !isAbsolute(dir) ||
      !process.env.BACKUP_KEY_FILE || !process.env.SECRET_KEY || !process.env.DATABASE_URL) {
    throw new Error("Missing configuration");
  }
  step = "creating encrypted backup";
  const path = await backup(dir);
  step = "checking encrypted header";
  const handle = await open(path, "r");
  try {
    const header = Buffer.alloc(8);
    await handle.read(header, 0, 8, 0);
    if (header.toString() !== "KNITENC1") throw new Error("Unexpected archive format");
  } finally {
    await handle.close();
  }
  step = "verifying backup";
  const temp = await mkdtemp(join(tmpdir(), "knit-verify-"));
  try {
    await unpack(path, temp);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  console.log("PASS Local encrypted backup verified:", basename(path));
  if (mode === "--upload") {
    const remote = remoteDir + basename(path);
    const expected = await digest(createReadStream(path));
    step = "uploading to knitdrive";
    await transfer(["copyto", path, remote, "--immutable"]);
    step = "checking downloaded archive";
    if (await transfer(["cat", remote]) !== expected) throw new Error("Checksum mismatch");
    console.log("PASS Remote copy verified:", basename(path));
    step = "backup retention";
    await retain(dir, basename(path));
    step = "recording verified upload";
    const marker = join(dir, ".drive-verified");
    await writeFile(marker + ".tmp", String(Date.now()), { mode: 0o600 });
    await rename(marker + ".tmp", marker);
  }
} catch {
  console.error("FAIL", step);
  process.exitCode = 1;
} finally {
  await pool.end();
}
