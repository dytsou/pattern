import { glob } from "node:fs/promises";
import { projectFiles } from "archunit";
import { describe, expect, it } from "vitest";

/**
 * Layer rules. Each side is a glob. Moved modules live in folders next to the
 * file they came from, so every side lists both the file and its folder.
 */
type Globs = string | string[];

/** archunit scans the whole project per rule, so allow more than the default 5 s. */
const ARCHUNIT = { timeout: 60_000 };

const list = (globs: Globs): string[] =>
  Array.isArray(globs) ? globs : [globs];

/** Core modules: top-level files, and the folders split out of them. */
const CORE: string[] = [
  "src/*.ts",
  "src/{decide,intersect,issue,pattern,properties,token}/**/*.ts",
];

/** Modules that must stay free of DPoP. */
const TOKEN_AND_PATTERN: string[] = [
  "src/{pattern,token,issue,types}.ts",
  "src/{pattern,token,issue,types}/**/*.ts",
];

/** Admin service facade and the folder split out of it. */
const SERVICE: string[] = [
  "src/hono/admin/service.ts",
  "src/hono/admin/service/**/*.ts",
];

/** Admin modules that must stay leaves, and the folders split out of them. */
const LEAVES: string[] = [
  "src/hono/admin/session.ts",
  "src/hono/admin/clock.ts",
  "src/hono/admin/grants.ts",
  "src/hono/admin/grants/**/*.ts",
  "src/hono/admin/roles-config.ts",
  "src/hono/admin/roles-config/**/*.ts",
];

async function expectClean(rule: { check(): Promise<unknown[]> }) {
  expect(await rule.check()).toEqual([]);
}

async function countMatches(pattern: string): Promise<number> {
  let count = 0;
  for await (const _file of glob(pattern)) count += 1;
  return count;
}

/**
 * Fails when a file matching `from` depends on a file matching `to`. A glob
 * that matches no file fails too, so a rule cannot pass without checking anything.
 */
async function mustNotDepend(from: Globs, to: Globs): Promise<void> {
  for (const pattern of [...list(from), ...list(to)]) {
    expect(
      await countMatches(pattern),
      `no files match ${pattern}`,
    ).toBeGreaterThan(0);
  }
  for (const source of list(from)) {
    for (const target of list(to)) {
      await expectClean(
        projectFiles()
          .inPath(source)
          .shouldNot()
          .dependOnFiles()
          .inPath(target),
      );
    }
  }
}

describe("layers", ARCHUNIT, () => {
  it("core does not depend on the Hono integration", async () => {
    await mustNotDepend(CORE, "src/hono/**");
  });

  it("core does not depend on tests", async () => {
    await mustNotDepend(CORE, "src/tests/**");
  });

  it("store does not depend on Hono or the pattern facade", async () => {
    await mustNotDepend("src/store/**", "src/hono/**");
    await mustNotDepend("src/store/**", [
      "src/pattern.ts",
      "src/pattern/**/*.ts",
    ]);
  });

  it.each([
    ["the admin service", SERVICE],
    ["the routes", "src/hono/admin/routes/**/*.ts"],
    [
      "the options",
      ["src/hono/admin/options.ts", "src/hono/admin/options/**/*.ts"],
    ],
    [
      "the roles config",
      ["src/hono/admin/roles-config.ts", "src/hono/admin/roles-config/**/*.ts"],
    ],
    ["the HTTP helpers", "src/hono/admin/http.ts"],
    ["the seal", ["src/hono/admin/seal.ts", "src/hono/admin/seal/**/*.ts"]],
    ["the origin guard", "src/hono/admin/origin.ts"],
    ["the composition root", "src/hono/admin/index.tsx"],
  ])("views do not depend on %s", async (_label, target) => {
    await mustNotDepend("src/hono/admin/views/**/*.tsx", target);
  });

  it("service does not depend on views or routes", async () => {
    await mustNotDepend(SERVICE, [
      "src/hono/admin/views/**/*.tsx",
      "src/hono/admin/routes/**/*.ts",
    ]);
  });

  it("routes do not depend on the composition root", async () => {
    await mustNotDepend(
      "src/hono/admin/routes/**/*.ts",
      "src/hono/admin/index.tsx",
    );
  });

  it.each(LEAVES)(
    "%s is a leaf: it does not depend on routes, views, or the service facade",
    async (source) => {
      await mustNotDepend(source, [
        "src/hono/admin/routes/**/*.ts",
        "src/hono/admin/views/**/*.tsx",
        ...SERVICE,
      ]);
    },
  );

  it("the request service does not depend on routes, views, or the service facade", async () => {
    await mustNotDepend(
      [
        "src/hono/admin/request-service.ts",
        "src/hono/admin/request-service/**/*.ts",
      ],
      [
        "src/hono/admin/routes/**/*.ts",
        "src/hono/admin/views/**/*.tsx",
        ...SERVICE,
      ],
    );
  });

  it("roles-config does not depend on options", async () => {
    await mustNotDepend(
      ["src/hono/admin/roles-config.ts", "src/hono/admin/roles-config/**/*.ts"],
      ["src/hono/admin/options.ts", "src/hono/admin/options/**/*.ts"],
    );
  });

  it("Hono middleware and introspect do not depend on the admin area", async () => {
    await mustNotDepend(
      [
        "src/hono/{middleware,introspect,index}.ts",
        "src/hono/middleware/**/*.ts",
      ],
      "src/hono/admin/**/*",
    );
  });
});

describe("dpop", ARCHUNIT, () => {
  it.each(["src/hono/**", "src/store/**"])(
    "dpop does not depend on %s",
    async (target) => {
      await mustNotDepend("src/dpop/**/*.ts", target);
    },
  );

  it("the core token and pattern modules do not depend on dpop", async () => {
    await mustNotDepend(TOKEN_AND_PATTERN, "src/dpop/**/*.ts");
  });
});

describe("d1 subpath", ARCHUNIT, () => {
  it("the main entry and core modules do not depend on the D1 adapters", async () => {
    await mustNotDepend(CORE, "src/d1/**/*.ts");
  });

  it.each(["src/dpop/**/*.ts", "src/ratelimit/**/*.ts"])(
    "%s does not depend on the D1 adapters",
    async (source) => {
      await mustNotDepend(source, "src/d1/**/*.ts");
    },
  );
});

describe("kv alternatives", ARCHUNIT, () => {
  it.each(["src/d1/**", "src/hono/**"])(
    "src/kv does not depend on %s",
    async (target) => {
      await mustNotDepend("src/kv/**/*.ts", target);
    },
  );
});

describe("cycles", ARCHUNIT, () => {
  it("no cycles in src", async () => {
    await expectClean(projectFiles().inPath("src/**").should().haveNoCycles());
  });
});
