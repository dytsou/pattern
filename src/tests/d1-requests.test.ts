import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { MemoryTokenStore } from "../store/memory.js";
import type { TokenRequest } from "../store/requests.js";
import { patternAdmin } from "../hono/index.js";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { D1RequestStore, type D1Like } from "../d1/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const migration = readFileSync(
  join(here, "../../migrations/0002_pattern_requests.sql"),
  "utf8",
);
const SECRET = "atomic-d1-test-secret-0123456789abcdef";
const MEMBER = [
  { method: "GET" as const, path: "/admin" },
  { method: "GET" as const, path: "/admin/slides" },
];

function sqliteD1(db: DatabaseSync): D1Like {
  return {
    prepare(query) {
      const stmt = db.prepare(query);
      return {
        bind(...values) {
          const params = values as SQLInputValue[];
          return {
            first: <T>() =>
              Promise.resolve((stmt.get(...params) ?? null) as T | null),
            run: () => {
              const result = stmt.run(...params);
              return Promise.resolve({
                meta: { changes: Number(result.changes) },
              });
            },
            all: <T>() =>
              Promise.resolve({ results: stmt.all(...params) as T[] }),
          };
        },
      };
    },
  };
}

function newDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(migration);
  return db;
}

function sampleRequest(overrides: Partial<TokenRequest> = {}): TokenRequest {
  return {
    id: "req-1",
    pollHash: "hash",
    name: "Speaker",
    days: 2,
    grants: [{ method: "GET", path: "/admin/slides" }],
    status: "pending",
    createdAt: 1_000,
    expiresAt: 9_000_000_000,
    ...overrides,
  };
}

function admin() {
  const db = newDb();
  const requests = new D1RequestStore(sqliteD1(db));
  const tokens = new MemoryTokenStore();
  const app = new Hono();
  app.route(
    "/",
    patternAdmin({
      basePath: "/admin",
      secret: () => SECRET,
      store: () => tokens,
      requests: () => requests,
      member: { grants: MEMBER },
      fallback: (c) => c.text("ok"),
    }),
  );
  const call = (path: string, init: RequestInit & { token?: string } = {}) => {
    const headers = new Headers(init.headers);
    if (init.token) headers.set("Authorization", `Bearer ${init.token}`);
    return app.request(`http://localhost${path}`, { ...init, headers });
  };
  const owner = async () => {
    const res = await call("/admin/bootstrap", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pattern-Secret": SECRET,
      },
      body: JSON.stringify({ name: "owner" }),
    });
    return ((await res.json()) as { token: string }).token;
  };
  const created = async () => {
    const res = await call("/admin/token-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Speaker",
        days: 1,
        grants: [{ method: "GET", path: "/admin/slides" }],
      }),
    });
    return (await res.json()) as { id: string; pollSecret: string };
  };
  const approve = (token: string, id: string) =>
    call(`/admin/manage/requests/${id}/approve`, {
      method: "POST",
      token,
      body: new URLSearchParams({ grants: "GET /admin/slides", days: "1" }),
    });
  const poll = (id: string, pollSecret: string) =>
    call(`/admin/token-requests/${id}`, { token: pollSecret });
  const activeNamed = async (name: string) =>
    (await tokens.list()).filter((t) => t.name === name && !t.revokedAt);
  return { requests, call, owner, created, approve, poll, activeNamed };
}

describe("D1RequestStore", () => {
  it("round-trips every field", async () => {
    const store = new D1RequestStore(sqliteD1(newDb()));
    const full = sampleRequest({
      status: "approved",
      approvedGrants: [{ method: "GET", path: "/admin/slides" }],
      approvedDays: 1,
      approvedToken: "v1.sealed",
      clientIp: "203.0.113.7",
      userAgent: "agent/1.0",
    });
    await store.put(full);
    expect(await store.get("req-1")).toEqual(full);
    expect(await store.list()).toEqual([full]);
  });

  it("changes a request's status only while it still has the expected status", async () => {
    const store = new D1RequestStore(sqliteD1(newDb()));
    await store.put(sampleRequest());
    const denied = sampleRequest({
      status: "denied",
      expiresAt: 9_100_000_000,
    });
    expect(await store.compareAndSetStatus("req-1", "pending", denied)).toBe(
      true,
    );
    expect(await store.compareAndSetStatus("req-1", "pending", denied)).toBe(
      false,
    );
    expect((await store.get("req-1"))?.status).toBe("denied");
  });

  it("hands a taken record out exactly once", async () => {
    const store = new D1RequestStore(sqliteD1(newDb()));
    await store.put(
      sampleRequest({ status: "approved", approvedToken: "v1.x" }),
    );
    expect((await store.take("req-1"))?.approvedToken).toBe("v1.x");
    expect(await store.take("req-1")).toBeNull();
    expect(await store.get("req-1")).toBeNull();
  });

  it("purges only requests that have expired", async () => {
    const store = new D1RequestStore(sqliteD1(newDb()));
    await store.put(sampleRequest({ id: "old", expiresAt: 100 }));
    await store.put(sampleRequest({ id: "new", expiresAt: 9_000_000_000 }));
    await store.purgeExpired(1_000);
    expect((await store.list()).map((r) => r.id)).toEqual(["new"]);
  });
});

describe("with patternAdmin", () => {
  it("lets exactly one of two concurrent approvals win, and revokes the loser's child", async () => {
    const { owner, created, approve, activeNamed } = admin();
    const token = await owner();
    const r = await created();
    const [a, b] = await Promise.all([
      approve(token, r.id),
      approve(token, r.id),
    ]);
    expect([a.status, b.status].sort()).toEqual([303, 400]);
    expect(await activeNamed("Speaker")).toHaveLength(1);
  });

  it("lets exactly one of two concurrent polls claim the approved token", async () => {
    const { owner, created, approve, poll } = admin();
    const token = await owner();
    const r = await created();
    await approve(token, r.id);
    const [p1, p2] = await Promise.all([
      poll(r.id, r.pollSecret),
      poll(r.id, r.pollSecret),
    ]);
    expect([p1.status, p2.status].sort()).toEqual([200, 404]);
  });
});
