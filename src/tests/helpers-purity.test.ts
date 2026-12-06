import { readFileSync } from "node:fs";
import { glob } from "node:fs/promises";
import { describe, expect, it } from "vitest";

/**
 * `helpers.ts` holds pure functions and constants. Anything that reads the
 * clock, draws randomness, logs, signs or imports keys, or keeps module state
 * belongs in `effects.ts` next to it.
 */
const EFFECTS: { name: string; pattern: RegExp }[] = [
  { name: "Date.now", pattern: /\bDate\.now\b/ },
  { name: "new Date()", pattern: /\bnew Date\(\s*\)/ },
  { name: "Math.random", pattern: /\bMath\.random\b/ },
  { name: "console", pattern: /\bconsole\.[a-z]+/ },
  { name: "crypto.getRandomValues", pattern: /\bcrypto\.getRandomValues\b/ },
  { name: "crypto.randomUUID", pattern: /\bcrypto\.randomUUID\b/ },
  {
    name: "crypto.subtle key or sign operation",
    pattern:
      /\bcrypto\.subtle\.(sign|verify|importKey|deriveKey|deriveBits|generateKey|encrypt|decrypt|wrapKey|unwrapKey)\b/,
  },
  { name: "process", pattern: /\bprocess\.[a-zA-Z]+/ },
  { name: "fetch", pattern: /\bfetch\s*\(/ },
  { name: "module-level let", pattern: /^let\s/m },
];

/** Blanks comments and string literals, keeping newlines so line numbers hold. */
function stripCommentsAndStrings(text: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, " ");
  return text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/\/\/[^\n]*/g, blank)
    .replace(
      /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g,
      blank,
    );
}

function effectsIn(file: string): string[] {
  const code = stripCommentsAndStrings(readFileSync(file, "utf8"));
  const found: string[] = [];
  for (const { name, pattern } of EFFECTS) {
    const match = pattern.exec(code);
    if (!match) continue;
    const line = code.slice(0, match.index).split("\n").length;
    found.push(`${name} at line ${line}`);
  }
  return found;
}

describe("helpers stay pure", () => {
  it("every helpers.ts is free of clock, randomness, logging, key, and module-state effects", async () => {
    const files: string[] = [];
    for await (const file of glob("src/**/helpers.ts")) files.push(file);
    expect(files.length, "no helpers.ts files found").toBeGreaterThan(0);

    const offenders = files.flatMap((file) =>
      effectsIn(file).map((effect) => `${file}: ${effect}`),
    );
    expect(offenders).toEqual([]);
  });
});
