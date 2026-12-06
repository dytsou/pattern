import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@dytsou\/pattern\/hono$/,
        replacement: join(root, "src/hono/index.ts"),
      },
      {
        find: /^@dytsou\/pattern$/,
        replacement: join(root, "src/index.ts"),
      },
    ],
  },
  test: {
    globals: true,
    include: ["src/tests/**/*.test.ts", "packages/*/test/**/*.test.ts"],
  },
});
