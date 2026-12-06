import { defineConfig } from "tsdown";

// Entries are the public subpaths in package.json "exports" plus the CLI bin.
// With an array, tsdown roots the output at the common base (src/), so each
// entry keeps its path: src/hono/index.ts -> dist/hono/index.js.
const config: ReturnType<typeof defineConfig> = defineConfig({
  entry: [
    "src/index.ts",
    "src/hono/index.ts",
    "src/d1/index.ts",
    "src/properties.ts",
    "src/cli.ts",
  ],
  format: "esm",
  // Keep .js (not .mjs) so the paths in package.json stay valid.
  fixedExtension: false,
  dts: true,
  // Package validation runs in CI only (CI env set) and fails the build on errors.
  // esm-only: the package ships no CJS, so CJS resolution is not checked.
  publint: { enabled: "ci-only", level: "error" },
  attw: { enabled: "ci-only", profile: "esm-only", level: "error" },
});

export default config;
