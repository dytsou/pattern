#!/usr/bin/env node
/// <reference types="node" />
/* pattern-admin: talk to a patternAdmin() deployment.

     pattern-admin bootstrap <site-url> [--days 365] [--name owner] [--base /admin] [--env-file .prod.vars]

   PATTERN_SECRET comes from the environment, or from --env-file. The owner token
   goes to stdout; its jti and expiry go to stderr. */
import { parseArgs } from "node:util";
import { trimTrailingSlashes } from "./path.js";

const usage =
  "Usage: pattern-admin bootstrap <site-url> [--days 365] [--name owner] [--base /admin] [--env-file <path>]";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    days: { type: "string" },
    name: { type: "string" },
    base: { type: "string", default: "/admin" },
    "env-file": { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});

const [command, site] = positionals;
if (values.help || command !== "bootstrap" || !site) fail(usage);

const envFile = values["env-file"];
if (envFile) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    fail(`Cannot read env file: ${envFile}`);
  }
}
const secret = process.env.PATTERN_SECRET;
if (!secret) fail("PATTERN_SECRET is not set (environment or --env-file).");

const days = values.days === undefined ? undefined : Number(values.days);
if (days !== undefined && !(Number.isFinite(days) && days > 0)) {
  fail(`Invalid --days: ${values.days}`);
}

const base = trimTrailingSlashes(values.base ?? "/admin");
let res: Response;
try {
  res = await fetch(new URL(`${base}/bootstrap`, site), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pattern-Secret": secret },
    body: JSON.stringify({ days, name: values.name }),
  });
} catch (error) {
  fail(
    `Cannot reach ${site}: ${(error as Error).cause ?? (error as Error).message}`,
  );
}
if (res.status === 409) {
  fail(
    'An active owner already exists. Revoke it first, or deploy with bootstrap: "always" to mint another.',
  );
}
if (!res.ok) fail(`Bootstrap failed: ${res.status} ${await res.text()}`);
const { token, jti, expiresAt } = (await res.json()) as {
  token: string;
  jti: string;
  expiresAt: number;
};
console.error(
  `owner token ${jti}, expires ${new Date(expiresAt * 1000).toISOString()}`,
);
console.log(token);
