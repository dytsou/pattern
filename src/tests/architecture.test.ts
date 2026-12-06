import { projectFiles } from "archunit";
import { describe, expect, it } from "vitest";

async function expectClean(rule: { check(): Promise<unknown[]> }) {
  expect(await rule.check()).toEqual([]);
}

describe("layers", () => {
  it("core does not depend on the Hono integration", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/*.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/hono/**"),
    );
  });

  it("core does not depend on tests", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/*.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/tests/**"),
    );
  });

  it("store does not depend on Hono or the pattern facade", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/store/**")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/hono/**"),
    );
    await expectClean(
      projectFiles()
        .inPath("src/store/**")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/pattern.ts"),
    );
  });

  it.each([
    "src/hono/admin/service.ts",
    "src/hono/admin/routes/**",
    "src/hono/admin/options.ts",
    "src/hono/admin/roles-config.ts",
    "src/hono/admin/http.ts",
    "src/hono/admin/seal.ts",
    "src/hono/admin/origin.ts",
    "src/hono/admin/index.tsx",
  ])("views do not depend on %s", async (target) => {
    await expectClean(
      projectFiles()
        .inPath("src/hono/admin/views/**")
        .shouldNot()
        .dependOnFiles()
        .inPath(target),
    );
  });

  it("service does not depend on views or routes", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/hono/admin/service.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/hono/admin/views/**"),
    );
    await expectClean(
      projectFiles()
        .inPath("src/hono/admin/service.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/hono/admin/routes/**"),
    );
  });

  it("routes do not depend on the composition root", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/hono/admin/routes/**")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/hono/admin/index.tsx"),
    );
  });

  it.each([
    "src/hono/admin/session.ts",
    "src/hono/admin/clock.ts",
    "src/hono/admin/grants.ts",
    "src/hono/admin/roles-config.ts",
  ])(
    "%s is a leaf: it does not depend on routes, views, or the service facade",
    async (source) => {
      for (const target of [
        "src/hono/admin/routes/**",
        "src/hono/admin/views/**",
        "src/hono/admin/service.ts",
      ]) {
        await expectClean(
          projectFiles()
            .inPath(source)
            .shouldNot()
            .dependOnFiles()
            .inPath(target),
        );
      }
    },
  );

  it("the request service does not depend on routes, views, or the service facade", async () => {
    for (const target of [
      "src/hono/admin/routes/**",
      "src/hono/admin/views/**",
      "src/hono/admin/service.ts",
    ]) {
      await expectClean(
        projectFiles()
          .inPath("src/hono/admin/request-service.ts")
          .shouldNot()
          .dependOnFiles()
          .inPath(target),
      );
    }
  });

  it("roles-config does not depend on options", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/hono/admin/roles-config.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/hono/admin/options.ts"),
    );
  });

  it("Hono middleware and introspection do not depend on the admin area", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/hono/{middleware,introspect,index}.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/hono/admin/**"),
    );
  });
});

describe("dpop", () => {
  it.each(["src/hono/**", "src/store/**"])(
    "dpop does not depend on %s",
    async (target) => {
      await expectClean(
        projectFiles()
          .inPath("src/dpop/**")
          .shouldNot()
          .dependOnFiles()
          .inPath(target),
      );
    },
  );

  it("the core token and pattern modules do not depend on dpop", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/{pattern,token,issue,types}.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/dpop/**"),
    );
  });
});

describe("d1 subpath", () => {
  it("the main entry and core modules do not depend on the D1 adapters", async () => {
    await expectClean(
      projectFiles()
        .inPath("src/*.ts")
        .shouldNot()
        .dependOnFiles()
        .inPath("src/d1/**"),
    );
  });

  it.each(["src/dpop/**", "src/ratelimit/**"])(
    "%s does not depend on the D1 adapters",
    async (source) => {
      await expectClean(
        projectFiles()
          .inPath(source)
          .shouldNot()
          .dependOnFiles()
          .inPath("src/d1/**"),
      );
    },
  );
});

describe("kv alternatives", () => {
  it.each(["src/d1/**", "src/hono/**"])(
    "src/kv does not depend on %s",
    async (target) => {
      await expectClean(
        projectFiles()
          .inPath("src/kv/**")
          .shouldNot()
          .dependOnFiles()
          .inPath(target),
      );
    },
  );
});

describe("cycles", () => {
  it("no cycles in src", async () => {
    await expectClean(projectFiles().inPath("src/**").should().haveNoCycles());
  });
});
