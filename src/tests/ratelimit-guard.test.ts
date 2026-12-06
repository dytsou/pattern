import { MemoryTokenStore } from "../store/memory.js";
import { patternAdmin } from "../hono/index.js";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { MemoryCounterStore, rateLimitGuard } from "../ratelimit/index.js";

const SECRET = "ratelimit-test-secret-0123456789abcdef";

function app(limits: Parameters<typeof rateLimitGuard>[0]["limits"]) {
  const root = new Hono();
  root.route(
    "/",
    patternAdmin({
      basePath: "/admin",
      secret: () => SECRET,
      store: () => new MemoryTokenStore(),
      guard: rateLimitGuard({
        store: new MemoryCounterStore(),
        limits,
        key: (c) => c.req.header("X-Test-Client") ?? "anon",
      }),
    }),
  );
  return root;
}

const login = (root: Hono, client = "a") =>
  root.request("http://localhost/admin/login", {
    method: "POST",
    headers: { "X-Test-Client": client },
    body: new URLSearchParams({ token: "nope" }),
  });

describe("rateLimitGuard with patternAdmin", () => {
  it("answers 429 with Retry-After once a client passes its login limit", async () => {
    const root = app({ login: { limit: 2, windowSeconds: 60 } });
    expect((await login(root)).status).toBe(401);
    expect((await login(root)).status).toBe(401);
    const blocked = await login(root);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).not.toBeNull();
    expect(await blocked.json()).toEqual({ error: "rate_limited" });
  });

  it("counts each client separately", async () => {
    const root = app({ login: { limit: 1, windowSeconds: 60 } });
    expect((await login(root, "a")).status).toBe(401);
    expect((await login(root, "a")).status).toBe(429);
    expect((await login(root, "b")).status).toBe(401);
  });

  it("leaves actions without a rule alone", async () => {
    const root = app({ bootstrap: { limit: 1, windowSeconds: 60 } });
    for (let i = 0; i < 5; i++) {
      expect((await login(root)).status).toBe(401);
    }
  });
});

describe("rateLimitGuard store per request", () => {
  it("resolves the store from each request's context", async () => {
    const stores = new Map<string, MemoryCounterStore>();
    const pick = (c: {
      req: { header: (n: string) => string | undefined };
    }) => {
      const tenant = c.req.header("X-Tenant") ?? "default";
      if (!stores.has(tenant)) stores.set(tenant, new MemoryCounterStore());
      return stores.get(tenant)!;
    };
    const root = new Hono();
    root.route(
      "/",
      patternAdmin({
        basePath: "/admin",
        secret: () => SECRET,
        store: () => new MemoryTokenStore(),
        guard: rateLimitGuard({
          store: pick,
          limits: { login: { limit: 1, windowSeconds: 60 } },
          key: () => "one",
        }),
      }),
    );
    const post = (tenant: string) =>
      root.request("http://localhost/admin/login", {
        method: "POST",
        headers: { "X-Tenant": tenant },
        body: new URLSearchParams({ token: "nope" }),
      });
    expect((await post("t1")).status).toBe(401);
    expect((await post("t1")).status).toBe(429);
    expect((await post("t2")).status).toBe(401);
    expect(stores.size).toBe(2);
  });
});
