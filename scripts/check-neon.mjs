// Read-only verification. Do not run the Playwright suite on a live branch.
import { Client } from "pg";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const { DATABASE_URL } = parseEnv(readFileSync(".env.local", "utf8"));
const url = new URL(DATABASE_URL);
if (!url.hostname.endsWith(".neon.tech") || url.pathname !== "/knit")
  throw Error("Expected Neon database knit. Check the selected database.");
url.searchParams.set("sslmode", "verify-full");
const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 15000 });
try {
  await client.connect();
  const { rows: [db] } = await client.query(`
    select current_database() as name, current_setting('server_version_num')::int as version,
      to_regclass('public.media_files') is not null as media,
      to_regclass('public.jobs') is not null as jobs,
      to_regclass('public.admins') is not null as admins`);
  if (db.name !== "knit" || Math.floor(db.version / 10000) !== 17)
    throw Error("Expected knit on PostgreSQL 17.");
  console.log("Connected to knit on PostgreSQL 17 over TLS.");
  console.log(db.media && db.jobs && db.admins ? "Core tables found." : "Schema setup pending.");
} finally {
  await client.end();
}
