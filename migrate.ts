import { migrate, pool } from "./lib/db";
await migrate();
await pool.end();
