import { defineConfig } from "@neon/config/v1";

// PostgreSQL is built in. Login and request handling stay in Next.js.
export default defineConfig({
  auth: false,
  envFiles: [".env.local"],
});
