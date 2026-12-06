import { defineConfig } from "vitest/config";

const config: ReturnType<typeof defineConfig> = defineConfig({
  test: {
    globals: true,
    include: ["src/tests/**/*.test.ts"],
  },
});

export default config;
