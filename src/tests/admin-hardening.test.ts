import { Hono } from "hono";
import type { Context } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { patternAdmin } from "../hono/admin/index.js";
import type { GuardAction } from "../hono/admin/options.js";
import { openToken, sealToken } from "../hono/admin/seal.js";
import { KvRequestStore, KvTokenStore } from "../store/index.js";
import { FakeKv } from "./helpers/fake-kv.js";
import { OTHER_SECRET, TEST_SECRET } from "./helpers/secret.js";

const ORIGIN = "http://localhost";
const DAY = 86400;
const MEMBER = [
  { method: "GET" as const, path: "/admin" },
  { method: "GET" as const, path: "/admin/slides" },
];
const SLIDES = [{ method: "GET" as const, path: "/admin/slides" }];

interface BuildOptions {
  kv?: FakeKv;
  secret?: string;
  previousSecrets?: string[];
  bootstrap?: "once" | "always";
  guard?: (c: Context, action: GuardAction) => Response | undefined;
  clientIp?: (c: Context) => string | undefined;
}

function build(opts: BuildOptions = {}) {
  const kv = opts.kv ?? new FakeKv();
  const secret = opts.secret ?? TEST_SECRET;
  const app = new Hono();
  app.route(
    "/",
    patternAdmin({
      basePath: "/admin",
      secret: () => secret,
      previousSecrets: opts.previousSecrets
        ? () => opts.previousSecrets!
        : undefined,
      bootstrap: opts.bootstrap,
      guard: opts.guard,
      clientIp: opts.clientIp,
      store: () => new KvTokenStore(kv, { requireRecord: true }),
      requests: () => new KvRequestStore(kv),
      member: { grants: MEMBER },
      fallback: (c) => c.text("ok"),
    }),
  );

  const call = (path: string, init: RequestInit & { token?: string } = {}) => {
    const headers = new Headers(init.headers);
    if (init.token) headers.set("Authorization", `Bearer ${init.token}`);
    return app.request(`${ORIGIN}${path}`, { ...init, headers });
  };
  const bootstrap = (name: string, withSecret = secret) =>
    call("/admin/bootstrap", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pattern-Secret": withSecret,
      },
      body: JSON.stringify({ name }),
    });
  const owner = async (name = "owner") =>
    (await (await bootstrap(name)).json()) as {
      token: string;
      jti: string;
      expiresAt: number;
    };
  const request = (body: unknown, headers: Record<string, string> = {}) =>
    call("/admin/token-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const approve = (token: string, id: string, grants: string) =>
    call(`/admin/manage/requests/${id}/approve`, {
      method: "POST",
      token,
      body: new URLSearchParams({ grants, days: "1" }),
    });
  return { kv, call, bootstrap, owner, request, approve };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("bootstrap", () => {
  it("refuses a second owner while one is active", async () => {
    const { bootstrap, owner } = build();
    await owner("first");
    const again = await bootstrap("second");
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "already_bootstrapped" });
  });

  it("allows a new owner once the previous one is revoked", async () => {
    const { call, bootstrap, owner } = build();
    const first = await owner("first");
    await call(`/admin/manage/tokens/${first.jti}/revoke`, {
      method: "POST",
      token: first.token,
    });
    expect((await bootstrap("second")).status).toBe(200);
  });

  it("mints a new owner on every call when bootstrap is always", async () => {
    const { bootstrap, owner } = build({ bootstrap: "always" });
    await owner("first");
    expect((await bootstrap("second")).status).toBe(200);
  });

  it("checks the secret before revealing that an owner exists", async () => {
    const { bootstrap, owner } = build();
    await owner();
    const wrong = await bootstrap("third", OTHER_SECRET);
    expect(wrong.status).toBe(403);
  });

  it("gives an owner 90 days by default", async () => {
    const { owner } = build();
    const o = await owner();
    const now = Math.floor(Date.now() / 1000);
    expect(o.expiresAt - now).toBeGreaterThan(90 * DAY - 60);
    expect(o.expiresAt - now).toBeLessThanOrEqual(90 * DAY);
  });
});

describe("guard", () => {
  it("runs before login, bootstrap, token requests and polls, and can refuse", async () => {
    const seen: GuardAction[] = [];
    const { call, bootstrap, request } = build({
      guard: (_c, action) => {
        seen.push(action);
        return new Response("slow down", { status: 429 });
      },
    });
    const login = await call("/admin/login", {
      method: "POST",
      body: new URLSearchParams({ token: "x" }),
    });
    expect(login.status).toBe(429);
    expect((await bootstrap("a")).status).toBe(429);
    expect((await request({ name: "a" })).status).toBe(429);
    expect(
      (await call("/admin/token-requests/abc", { token: "x" })).status,
    ).toBe(429);
    expect(seen).toEqual(["login", "bootstrap", "token-request", "token-poll"]);
  });

  it("lets a request through when it returns undefined", async () => {
    const { request } = build({ guard: () => undefined });
    expect((await request({ name: "a" })).status).toBe(201);
  });
});

describe("cross-site requests", () => {
  const cookiePost = (
    call: ReturnType<typeof build>["call"],
    token: string,
    headers: Record<string, string>,
  ) =>
    call("/admin/manage/", {
      method: "POST",
      headers: {
        Cookie: `pattern_admin=${token}`,
        "Content-Type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: new URLSearchParams({ name: "helper", days: "1" }),
    });

  it("refuses a cookie-authenticated POST whose Origin is another site", async () => {
    const { call, owner } = build();
    const o = await owner();
    const res = await cookiePost(call, o.token, {
      Origin: "https://evil.example",
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "cross_origin" });
  });

  it("accepts the same POST from the app's own origin", async () => {
    const { call, owner } = build();
    const o = await owner();
    const res = await cookiePost(call, o.token, { Origin: ORIGIN });
    expect(res.status).toBe(200);
  });

  it("refuses a request without Origin that the browser marks cross-site", async () => {
    const { call, owner } = build();
    const o = await owner();
    const res = await cookiePost(call, o.token, {
      "Sec-Fetch-Site": "cross-site",
    });
    expect(res.status).toBe(403);
  });

  it("refuses an opaque Origin", async () => {
    const { call, owner } = build();
    const o = await owner();
    const res = await cookiePost(call, o.token, { Origin: "null" });
    expect(res.status).toBe(403);
  });

  it("does not apply to bearer-authenticated requests", async () => {
    const { call, owner } = build();
    const o = await owner();
    const res = await call("/admin/manage/tokens", {
      method: "POST",
      token: o.token,
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify({ name: "api", days: 1 }),
    });
    expect(res.status).toBe(200);
  });

  it("does not apply to anonymous token requests", async () => {
    const { request } = build();
    const res = await request(
      { name: "anon" },
      { Origin: "https://evil.example" },
    );
    expect(res.status).toBe(201);
  });
});

describe("per-requester cap", () => {
  it("evicts the requester's own oldest request past five, and leaves other requesters alone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { call, request } = build({
      clientIp: (c) => c.req.header("X-Test-Ip") ?? undefined,
    });

    vi.setSystemTime(1_000_000);
    const other = (await (
      await request({ name: "other" }, { "X-Test-Ip": "198.51.100.9" })
    ).json()) as { id: string; pollSecret: string };

    const mine: { id: string; pollSecret: string }[] = [];
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(1_000_001 + i);
      mine.push(
        (await (
          await request({ name: `a${i}` }, { "X-Test-Ip": "203.0.113.7" })
        ).json()) as { id: string; pollSecret: string },
      );
    }

    const poll = (r: { id: string; pollSecret: string }) =>
      call(`/admin/token-requests/${r.id}`, { token: r.pollSecret });
    expect((await poll(mine[0]!)).status).toBe(404);
    expect((await poll(mine[1]!)).status).toBe(200);
    expect((await poll(other)).status).toBe(200);
  });
});

describe("requester details", () => {
  it("shows the requester's address and User-Agent to the owner", async () => {
    const { call, owner, request } = build();
    const o = await owner();
    await request(
      { name: "Speaker" },
      { "CF-Connecting-IP": "203.0.113.7", "User-Agent": "TestAgent/1.0" },
    );
    const html = await (
      await call("/admin/manage/", { token: o.token })
    ).text();
    expect(html).toContain("203.0.113.7");
    expect(html).toContain("TestAgent/1.0");
  });
});

describe("approved tokens at rest", () => {
  it("seals the approved token in the store and hands it over once", async () => {
    const { kv, call, owner, request, approve } = build();
    const o = await owner();
    const r = (await (
      await request({ name: "Speaker", days: 1, grants: SLIDES })
    ).json()) as { id: string; pollSecret: string };
    await approve(o.token, r.id, "GET /admin/slides");

    const stored = JSON.parse(kv.entries.get(`pattern:req:${r.id}`)!.value) as {
      approvedToken?: string;
    };
    expect(stored.approvedToken?.startsWith("v1.")).toBe(true);
    expect(stored.approvedToken).not.toContain("pat.");

    const claimed = (await (
      await call(`/admin/token-requests/${r.id}`, { token: r.pollSecret })
    ).json()) as { status: string; token: string };
    expect(claimed.status).toBe("approved");
    expect(claimed.token.startsWith("pat.")).toBe(true);

    const again = await call(`/admin/token-requests/${r.id}`, {
      token: r.pollSecret,
    });
    expect(again.status).toBe(404);
  });

  it("opens an approval sealed under the previous secret during a rotation", async () => {
    const kv = new FakeKv();
    const before = build({ kv, secret: OTHER_SECRET });
    const o = await before.owner();
    const r = (await (
      await before.request({ name: "Speaker", days: 1, grants: SLIDES })
    ).json()) as { id: string; pollSecret: string };
    await before.approve(o.token, r.id, "GET /admin/slides");

    const after = build({
      kv,
      secret: TEST_SECRET,
      previousSecrets: [OTHER_SECRET],
    });
    const claimed = (await (
      await after.call(`/admin/token-requests/${r.id}`, { token: r.pollSecret })
    ).json()) as { status: string; token: string };
    expect(claimed.status).toBe("approved");
    expect(claimed.token.startsWith("pat.")).toBe(true);
  });
});

describe("sealed token helpers", () => {
  it("opens only with the right key and request id", async () => {
    const sealed = await sealToken("pat.a.b", [TEST_SECRET], "req-1");
    expect(await openToken(sealed, [TEST_SECRET], "req-1")).toBe("pat.a.b");
    expect(await openToken(sealed, [TEST_SECRET], "req-2")).toBeNull();
    expect(await openToken(sealed, [OTHER_SECRET], "req-1")).toBeNull();
    expect(await openToken("pat.a.b", [TEST_SECRET], "req-1")).toBeNull();
  });

  it("refuses to seal without a key", async () => {
    await expect(sealToken("pat.a.b", [], "req-1")).rejects.toThrow(
      /needs a key/,
    );
  });
});
