import { attachDatabasePool } from "@vercel/functions";
import { functionsMode } from "./provider";
import { logFailure } from "./log";
import { validateRecord } from "./schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql, type SQL } from "drizzle-orm";
import { Pool } from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import { migrationFiles, verifyHistory, type Applied } from "./migrations";
export { sql };
export type Data = Record<string, string>;
export type Item = {
  id: string;
  kind: string;
  owner: string | null;
  peer: string | null;
  parent: string | null;
  d: Data;
  pos: string;
  created: Date;
  revision: number;
};
export type Student = {
  id: string;
  email: string;
  name: string;
  branch: string;
  year: number | null;
  program: string | null;
  year_offset: number;
  alumni?: boolean;
  roll: string;
  suspended: boolean;
};
export type Admin = {
  id: string;
  username: string;
  role: string;
  grants: Record<string, string[]>;
  active: boolean;
  password: string;
  device: string;
  last_step: string;
  email_otp: string | null;
};
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 4000,
  max: functionsMode() ? 4 : 12,
});
if (process.env.VERCEL === "1") attachDatabasePool(pool);
pool.on("error", () => logFailure("db_connection_lost"));
const db = drizzle(pool);
const context = new AsyncLocalStorage<Pick<typeof db, "execute">>();

// Use the current transaction for nested calls and return typed database rows.
export async function rows<T = Item>(statement: SQL): Promise<T[]> {
  const result = await (context.getStore() ?? db).execute(statement);
  // Drizzle exposes raw timestamptz values as strings on execute().
  const data = result.rows ?? [];
  for (const row of data) {
    // Covers list/get, joined reads and RETURNING from transactional bulk updates.
    if (typeof row.kind === "string" && Object.hasOwn(row, "d")) validateRecord(row.kind, row.d);
    for (const column of ["created", "expires", "available"]) {
      if (typeof row[column] === "string") row[column] = new Date(row[column]);
    }
  }
  return data as T[];
}
export async function one<T = Item>(statement: SQL) {
  return (await rows<T>(statement))[0] as T | undefined;
}

// Propagate the same transaction to record, audit and outbox writes.
export function atomic<T>(fn: () => Promise<T>) {
  return db.transaction((tx) => context.run(tx, fn));
}

// Serialize a named operation until the current transaction ends.
export function lock(key: string) {
  return rows(sql`select pg_advisory_xact_lock(hashtextextended(${key},0))`);
}
export const list = (kind: string, filter: SQL = sql`true`) =>
  rows(sql`select * from records where kind=${kind} and (${filter}) order by pos,id`);
export const get = (kind: string, id: string, write = false) =>
  one(sql`select * from records where kind=${kind} and id=${id} ${write ? sql`for update` : sql``}`);
export async function add(
  kind: string,
  data: Data,
  owner: string | null = null,
  parent: string | null = null,
  peer: string | null = null,
) {
  validateRecord(kind, data);
  return (await one(
    sql`insert into records(kind,d,owner,parent,peer) values(${kind},${JSON.stringify(data)}::jsonb,${owner},${parent},${peer}) returning *`,
  ))!;
}
export async function update(item: Item, data: Data, parent = item.parent) {
  validateRecord(item.kind, data);
  return (await one(
    sql`update records set d=${JSON.stringify(data)}::jsonb,parent=${parent},revision=revision+1 where id=${item.id} and kind=${item.kind} returning *`,
  ))!;
}

export function inTransaction<T>(fn: () => Promise<T>) {
  return context.getStore() ? fn() : atomic(fn);
}

async function history() {
  return rows<Applied>(sql`select name,checksum from migrations order by name`);
}

export async function migrationsCurrent() {
  const files = await migrationFiles();
  const applied = await history();
  verifyHistory(files, applied);
  return files.length === applied.length;
}

// Only one process may apply the ordered SQL files at a time.
export async function migrate() {
  await atomic(async () => {
    await lock("migrations");
    const files = await migrationFiles();
    await rows(sql`create table if not exists migrations(name text primary key,checksum text not null)`);
    const legacy = !(await one(
      sql`select 1 from information_schema.columns where table_schema=current_schema() and table_name='migrations' and column_name='checksum'`,
    ));
    if (legacy) await rows(sql`alter table migrations add column checksum text`);
    const applied = await history();
    verifyHistory(files, applied, legacy);
    if (legacy) {
      for (const f of files.slice(0, applied.length))
        await rows(sql`update migrations set checksum=${f.checksum} where name=${f.name}`);
      await rows(sql`alter table migrations alter column checksum set not null`);
    }
    for (const f of files.slice(applied.length)) {
      await rows(sql.raw(f.source));
      await rows(sql`insert into migrations(name,checksum) values(${f.name},${f.checksum})`);
    }
  });
}
