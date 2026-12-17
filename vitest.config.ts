import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/*.test.ts"],
    fileParallelism: false,
    testTimeout: 45000,
    hookTimeout: 30000,
    pool: "threads",
    maxWorkers: 1,
  },
});
