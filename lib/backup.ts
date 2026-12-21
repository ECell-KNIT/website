import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createConnection } from "node:net";
import { pipeline } from "node:stream/promises";
import { createEncryptor, createDecryptor, headerSize, tagSize } from "./backup-crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readdir, lstat, realpath, rm, rename, open } from "node:fs/promises";
import { join, resolve, sep, dirname } from "node:path";
import { createHmac } from "node:crypto";
import { pool, atomic, lock } from "./db";
import { root, filename } from "./media";
import { sign, same, check } from "./core";
import { z } from "zod";
const run = promisify(execFile);
const stamp = () => new Date().toISOString().replace(/[-:.]/g, "");
const archive = /^ecell-\d{8}T\d{9}Z\.knit$/;
function pg(command: string, args: string[]) {
  const u = new URL(process.env.DATABASE_URL!);
  return run(command, args, {
    env: {
      ...process.env,
      PGHOST: u.hostname,
      PGUSER: decodeURIComponent(u.username),
      PGDATABASE: u.pathname.slice(1),
      PGPORT: u.port || "5432",
      PGPASSWORD: decodeURIComponent(u.password),
    },
    maxBuffer: 4194304,
  });
}
async function integrity(path: string) {
  const { stdout } = await pg("pg_restore", ["--list", path]);
  for (const t of ["migrations", "admins", "records", "sessions", "jobs", "students"])
    check(stdout.includes(" TABLE public " + t + " "), "Incomplete database archive.");
  await pg("pg_restore", [`--file=${process.platform === "win32" ? "NUL" : "/dev/null"}`, path]);
}
async function safeRoot() {
  await mkdir(root(), { recursive: true, mode: 0o700 });
  check(!(await lstat(root())).isSymbolicLink(), "Unsafe media directory.");
}
export async function backup(directory: string, keep?: number, prefix = "ecell-") {
  if (keep !== undefined) z.number().int().positive().parse(keep);
  await safeRoot();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const dir = await realpath(directory),
    data = await realpath(dirname(root()));
  check(dir !== data && !dir.startsWith(data + sep), "Store backups outside DATA_DIR.");
  const { cipher, header: envelope } = await createEncryptor();
  const stage = await mkdtemp(join(dir, ".snapshot-"));
  const target = join(dir, prefix + stamp() + ".knit");
  try {
    await atomic(async () => {
      await lock("files");
      const dump = join(stage, "db.dump");
      await pg("pg_dump", ["-Fc", "--no-owner", "--no-privileges", "-f", dump]);
      await integrity(dump);
      const out = await open(join(stage, "snapshot"), "wx", 0o600);
      const mac = createHmac("sha256", sign("archive-v1"));
      async function append(bytes: Buffer) {
        mac.update(bytes);
        await out.writeFile(cipher.update(bytes));
      }
      try {
        await out.writeFile(envelope);
        for (const name of ["db.dump", ...(await readdir(root())).sort()]) {
          const path = name === "db.dump" ? dump : join(root(), name);
          const stat = await lstat(path);
          check(stat.isFile() && (path === dump || filename.test(name)), "Unexpected media entry.");
          const header = Buffer.alloc(64);
          header.write(name);
          header.writeBigUInt64BE(BigInt(stat.size), 56);
          await append(header);
          for await (const bytes of createReadStream(path)) await append(bytes);
        }
        await out.writeFile(cipher.update(mac.digest()));
        await out.writeFile(cipher.final());
        await out.writeFile(cipher.getAuthTag());
        await out.sync();
      } finally {
        await out.close();
      }
    });
    await rename(join(stage, "snapshot"), target);
    if (keep) {
      const old = (await readdir(dir))
        .filter((n) => archive.test(n) && join(dir, n) !== target)
        .sort()
        .reverse();
      for (const n of old.slice(keep - 1))
        if ((await lstat(join(dir, n))).isFile()) await rm(join(dir, n));
    }
    return target;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
export async function unpack(path: string, stage: string) {
  const stat = await lstat(path);
  check(stat.isFile() && stat.size > 96, "Invalid archive.");

  const input = await open(path, "r");
  const header = Buffer.alloc(headerSize);
  const tag = Buffer.alloc(tagSize);
  const end = stat.size - tagSize;

  try {
    check((await input.read(header, 0, headerSize, 0)).bytesRead === headerSize);
    check((await input.read(tag, 0, tagSize, end)).bytesRead === tagSize);
  } finally {
    await input.close();
  }

  if (header.subarray(0, 8).equals(Buffer.from("db.dump\0"))) {
    return unpackPayload(path, stage);
  }

  const decipher = await createDecryptor(header, tag);
  const temp = await mkdtemp(join(stage, ".decrypt-"));
  const payload = join(temp, "payload");

  try {
    await pipeline(
      createReadStream(path, { start: headerSize, end: end - 1 }),
      decipher,
      createWriteStream(payload, { flags: "wx", mode: 0o600 }),
    );

    await unpackPayload(payload, stage);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function unpackPayload(path: string, stage: string) {
  const stat = await lstat(path);
  check(stat.isFile() && stat.size > 96, "Invalid archive.");
  const input = await open(path, "r");
  const mac = createHmac("sha256", sign("archive-v1"));
  let offset = 0;
  async function take(n: number, hash = true) {
    const b = Buffer.alloc(n);
    check((await input.read(b, 0, n, offset)).bytesRead === n, "Truncated archive.");
    offset += n;
    if (hash) mac.update(b);
    return b;
  }
  try {
    await mkdir(join(stage, "images"));
    while (offset < stat.size - 32) {
      const head = await take(64),
        name = head.toString("utf8", 0, 56).replace(/\0+$/, ""),
        size = Number(head.readBigUInt64BE(56));
      check(
        (offset === 64 ? name === "db.dump" : filename.test(name)) &&
          size > 0 &&
          size <= stat.size - offset - 32,
        "Unsafe or incomplete archive.",
      );
      const dest = await open(join(stage, name === "db.dump" ? "" : "images", name), "wx", 0o600);
      try {
        for (let left = size; left > 0; left -= 65536)
          await dest.writeFile(await take(Math.min(left, 65536)));
      } finally {
        await dest.close();
      }
    }
    check(same(mac.digest("hex"), (await take(32, false)).toString("hex")), "Integrity check failed.");
    await integrity(join(stage, "db.dump"));
  } finally {
    await input.close();
  }
}
async function offline() {
  await new Promise<void>((ok, fail) => {
    const s = createConnection({
      port: Number(process.env.PORT || 3000),
      host: process.env.RESTORE_HOST || "127.0.0.1",
    });
    s.setTimeout(2000, () => s.destroy(new Error("Listener check failed")));
    s.once("connect", () => {
      s.destroy();
      fail(new Error("Service port is active"));
    });
    s.once("error", (err: NodeJS.ErrnoException) => (err.code === "ECONNREFUSED" ? ok() : fail(err)));
  });
}
export async function restore(path: string, answer: string, dir: string) {
  check(answer === "RESTORE", "Cancelled. No data changed.");
  const guard = await pool.connect();
  try {
    check(
      (await guard.query("select pg_try_advisory_lock(948111) as stopped")).rows[0].stopped,
      "Stop app and workers first.",
    );
    await offline();
    await safeRoot();
    const stage = await mkdtemp(join(dirname(root()), ".restore-"));
    try {
      await unpack(resolve(path), stage);
      const before = await backup(dir, undefined, "before-restore-");
      await offline();
      const old = join(stage, "previous");
      await rename(root(), old);
      try {
        await rename(join(stage, "images"), root());
        await pg("pg_restore", [
          "--single-transaction",
          "--clean",
          "--if-exists",
          "--no-owner",
          "--no-privileges",
          "-d",
          new URL(process.env.DATABASE_URL!).pathname.slice(1),
          join(stage, "db.dump"),
        ]);
      } catch (err) {
        await rm(root(), { force: true, recursive: true });
        await rename(old, root());
        throw err;
      }
      await guard.query(
        "truncate sessions,challenges,receipts; update jobs set state='Skipped',payload=null where state in ('Queued','Sending')",
      );
      return before;
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  } finally {
    await guard.query("select pg_advisory_unlock(948111)");
    guard.release();
  }
}
