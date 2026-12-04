import { TEST_SECRET } from "./helpers/secret.js";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminRoles, patternAdmin } from "../hono/admin/index.js";
import { createPattern } from "../pattern.js";
import { KvRequestStore, KvTokenStore } from "../store/index.js";
import type { Grant } from "../types.js";
import { FakeKv } from "./helpers/fake-kv.js";

const SECRET = TEST_SECRET;
const ORIGIN = "http://localhost";
const MEMBER: Grant[] = [
  { method: "GET", path: "/admin" },
  { method: "GET", path: "/admin/slides" },
];

function setup(opts: { requests?: boolean } = {}) {
  const kv = new FakeKv();
  const app = new Hono();
  app.route(
    "/",
    patternAdmin({
      basePath: "/admin",
      secret: () => SECRET,
      bootstrap: "always",
      store: () => new KvTokenStore(kv, { requireRecord: true }),
      requests:
        opts.requests === false ? undefined : () => new KvRequestStore(kv),
      member: { grants: MEMBER },
      fallback: (c) => c.text("ok"),
    }),
  );

  const call = (path: string, init: RequestInit & { token?: string } = {}) => {
    const headers = new Headers(init.headers);
    if (init.token) headers.set("Authorization", `Bearer ${init.token}`);
    return app.request(`${ORIGIN}${path}`, { ...init, headers });
  };
  const json = (body: unknown) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const form = (token: string, path: string, fields: Record<string, string>) =>
    call(path, { method: "POST", token, body: new URLSearchParams(fields) });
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
  const bootstrap = async (body: { name: string; days?: number }) => {
    const res = await call("/admin/bootstrap", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pattern-Secret": SECRET,
      },
      body: JSON.stringify(body),
    });
    return (await res.json()) as {
      token: string;
      jti: string;
      expiresAt: number;
    };
  };
  const request = (body: unknown) => call("/admin/token-requests", json(body));
  const poll = (id: string, secret: string) =>
    call(`/admin/token-requests/${id}`, { token: secret });
  const created = async (
    body: unknown = {
      name: "Speaker A",
      days: 2,
      grants: [{ method: "GET", path: "/admin/slides" }],
    },
  ) => {
    const res = await request(body);
    return (await res.json()) as {
      id: string;
      pollSecret: string;
      status: string;
      expiresAt: number;
    };
  };
  return { kv, call, json, form, owner, bootstrap, request, poll, created };
}

const approvePath = (id: string) => `/admin/manage/requests/${id}/approve`;
const denyPath = (id: string) => `/admin/manage/requests/${id}/deny`;

describe("token requests", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("anyone can ask, and the poll secret is returned once and stored only as a hash", async () => {
    const { kv, request } = setup();
    const res = await request({
      name: "Speaker A",
      days: 2,
      grants: [{ method: "GET", path: "/admin/slides" }],
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      id: string;
      pollSecret: string;
      status: string;
    };
    expect(body.status).toBe("pending");
    expect(body.pollSecret).toHaveLength(64);
    const stored = [...kv.entries.values()].map((e) => e.value).join("\n");
    expect(stored).toContain("Speaker A");
    expect(stored).not.toContain(body.pollSecret);
  });

  it("stays pending until an owner decides, and hides wrong secrets and unknown ids", async () => {
    const { poll, created } = setup();
    const r = await created();
    expect(await (await poll(r.id, r.pollSecret)).json()).toEqual({
      status: "pending",
      expiresAt: r.expiresAt,
    });
    expect((await poll(r.id, "wrong")).status).toBe(404);
    expect((await poll(crypto.randomUUID(), r.pollSecret)).status).toBe(404);
  });

  it("an owner approves on the management page, and the requester claims the token once", async () => {
    const { owner, form, call, poll, created } = setup();
    const token = await owner();
    const r = await created();

    const page = await (await call("/admin/manage/", { token })).text();
    expect(page).toContain("Speaker A");
    expect(page).toContain("GET /admin/slides");

    const approve = await form(token, approvePath(r.id), {
      grants: "GET /admin/slides",
      days: "2",
    });
    expect(approve.status).toBe(303);

    // Approved, and still only the right secret can claim it.
    expect((await poll(r.id, "wrong")).status).toBe(404);
    const claimed = await poll(r.id, r.pollSecret);
    expect(claimed.status).toBe(200);
    const got = (await claimed.json()) as { status: string; token: string };
    expect(got.status).toBe("approved");
    expect((await call("/admin/slides", { token: got.token })).status).toBe(
      200,
    );
    expect((await call("/admin", { token: got.token })).status).toBe(403);

    // Delivered once: a second claim finds nothing.
    expect((await poll(r.id, r.pollSecret)).status).toBe(404);

    // It is listed like any other token, so the owner can see and revoke it.
    const list = (await (
      await call("/admin/manage/tokens", { token })
    ).json()) as { tokens: { name: string; kind: string }[] };
    expect(list.tokens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Speaker A", kind: "access" }),
      ]),
    );
  });

  it("approval can narrow the grants and the days, and the token carries exactly that", async () => {
    const { owner, form, call, poll, created } = setup();
    const token = await owner();
    const r = await created({
      name: "Speaker B",
      days: 5,
      grants: [{ method: "GET", path: "/admin/slides" }],
    });
    await form(token, approvePath(r.id), { grants: "GET /admin", days: "1" });

    const got = (await (await poll(r.id, r.pollSecret)).json()) as {
      token: string;
      expiresAt: number;
    };
    expect((await call("/admin", { token: got.token })).status).toBe(200);
    expect((await call("/admin/slides", { token: got.token })).status).toBe(
      403,
    );
    const lifetime = got.expiresAt - Math.floor(Date.now() / 1000);
    expect(lifetime).toBeGreaterThan(23 * 3600);
    expect(lifetime).toBeLessThanOrEqual(86400);
  });

  it("approval cannot widen past the member grants, and a malformed grant line is refused", async () => {
    const { owner, form, poll, created } = setup();
    const token = await owner();
    const r = await created();

    const wide = await form(token, approvePath(r.id), {
      grants: "POST /admin/slides",
      days: "2",
    });
    expect(wide.status).toBe(400);
    expect(await wide.text()).toContain(
      "Grants cannot exceed the member grants.",
    );

    const bad = await form(token, approvePath(r.id), {
      grants: "GET",
      days: "2",
    });
    expect(bad.status).toBe(400);
    expect(await bad.text()).toContain("Each grant must be a line like");

    // Both refusals leave the request pending.
    expect(await (await poll(r.id, r.pollSecret)).json()).toEqual({
      status: "pending",
      expiresAt: r.expiresAt,
    });
  });

  it("refuses a request with no name, malformed grants, or grants beyond the member grants", async () => {
    const { request } = setup();
    expect(await (await request({ days: 1 })).json()).toEqual({
      error: "name_required",
    });
    expect(await (await request({ name: "x", grants: [] })).json()).toEqual({
      error: "invalid_grants",
    });
    expect(
      await (
        await request({ name: "x", grants: [{ method: "GET", path: "admin" }] })
      ).json(),
    ).toEqual({ error: "invalid_grants" });
    const wide = await request({
      name: "x",
      grants: [{ method: "POST", path: "/admin" }],
    });
    expect(wide.status).toBe(400);
    expect(await wide.json()).toEqual({ error: "exceeds_member_grants" });
  });

  it("only an owner can decide a request", async () => {
    const { owner, form, call, json, created } = setup();
    const token = await owner();
    const issued = (await (
      await call("/admin/manage/tokens", {
        ...json({ name: "member", days: 1 }),
        token,
      })
    ).json()) as { token: string };
    const r = await created();

    const approve = await form(issued.token, approvePath(r.id), {
      grants: "GET /admin",
      days: "1",
    });
    expect(approve.status).toBe(403);
    const deny = await form(issued.token, denyPath(r.id), {});
    expect(deny.status).toBe(403);
  });

  it("a denied request tells the requester so, and cannot be decided again", async () => {
    const { owner, form, poll, created } = setup();
    const token = await owner();
    const r = await created();

    await form(token, denyPath(r.id), {});
    expect(await (await poll(r.id, r.pollSecret)).json()).toEqual({
      status: "denied",
    });

    const again = await form(token, approvePath(r.id), {
      grants: "GET /admin",
      days: "1",
    });
    expect(again.status).toBe(400);
    expect(await again.text()).toContain("already decided");
  });

  it("keeps at most 50 pending requests by evicting the oldest, so a flood cannot lock out new ones", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { poll, created } = setup();
    const first: { id: string; pollSecret: string }[] = [];
    for (let i = 0; i < 50; i++) {
      vi.setSystemTime(1_000_000 + i);
      first.push(await created({ name: `s${i}` }));
    }
    vi.setSystemTime(1_000_000 + 50);
    const newest = await created({ name: "s50" });

    // The oldest pending request was evicted; the rest and the new one are still pending.
    expect((await poll(first[0]!.id, first[0]!.pollSecret)).status).toBe(404);
    expect((await poll(first[1]!.id, first[1]!.pollSecret)).status).toBe(200);
    expect((await poll(newest.id, newest.pollSecret)).status).toBe(200);
  });

  it("the request store refuses a KV namespace without delete", () => {
    expect(
      () =>
        new KvRequestStore({
          get: async () => null,
          put: async () => undefined,
          list: async () => ({ keys: [], list_complete: true as const }),
        }),
    ).toThrow(/delete/);
  });

  it("the approved token is the approving owner's child, so revoking that owner revokes it", async () => {
    const { call, bootstrap, form, poll, created } = setup();
    const admin = await bootstrap({ name: "admin" });
    const approver = await bootstrap({ name: "approver", days: 30 });
    const r = await created({
      name: "Speaker C",
      days: 1,
      grants: [{ method: "GET", path: "/admin/slides" }],
    });
    await form(approver.token, approvePath(r.id), {
      grants: "GET /admin/slides",
      days: "1",
    });
    const claimed = (await (await poll(r.id, r.pollSecret)).json()) as {
      token: string;
    };
    expect((await call("/admin/slides", { token: claimed.token })).status).toBe(
      200,
    );

    // Revoking the approving owner cascades to the token it approved. A revoked token is 401.
    await call(`/admin/manage/tokens/${approver.jti}/revoke`, {
      method: "POST",
      token: admin.token,
    });
    expect((await call("/admin/slides", { token: claimed.token })).status).toBe(
      401,
    );

    // A revoked owner cannot approve anything further.
    const r2 = await created({ name: "Speaker D" });
    const refused = await form(approver.token, approvePath(r2.id), {
      grants: "GET /admin/slides",
      days: "1",
    });
    expect(refused.status).toBe(401);
  });

  it("an approved token cannot outlive the owner who approved it", async () => {
    const { bootstrap, form, poll, created } = setup();
    const approver = await bootstrap({ name: "short", days: 1 });
    const r = await created();
    await form(approver.token, approvePath(r.id), {
      grants: "GET /admin/slides",
      days: "30",
    });
    const got = (await (await poll(r.id, r.pollSecret)).json()) as {
      expiresAt: number;
    };
    expect(got.expiresAt).toBeLessThanOrEqual(approver.expiresAt);
  });

  it("an approved token verifies on the secret without admin roles, while a direct member token needs adminRoles", async () => {
    const { kv, bootstrap, form, json, call, poll, created } = setup();
    const admin = await bootstrap({ name: "admin" });
    const r = await created();
    await form(admin.token, approvePath(r.id), {
      grants: "GET /admin/slides",
      days: "1",
    });
    const claimed = (await (await poll(r.id, r.pollSecret)).json()) as {
      token: string;
    };
    const store = () => new KvTokenStore(kv, { requireRecord: true });

    // An app's own verifier: same secret and store, no admin roles.
    const plain = await createPattern({ secret: SECRET, store: store() });
    expect(
      await plain.decide(claimed.token, "GET", "/admin/slides"),
    ).toMatchObject({ allow: true });

    // A member token issued directly is signed with a role name only.
    const direct = (await (
      await call("/admin/manage/tokens", {
        ...json({ name: "member", days: 1 }),
        token: admin.token,
      })
    ).json()) as { token: string };
    expect(await plain.decide(direct.token, "GET", "/admin")).toEqual({
      allow: false,
      reason: "invalid_token",
    });
    const withRoles = await createPattern({
      secret: SECRET,
      store: store(),
      roles: adminRoles({ basePath: "/admin", member: { grants: MEMBER } }),
    });
    expect(await withRoles.decide(direct.token, "GET", "/admin")).toMatchObject(
      { allow: true },
    );
  });

  it("an approved row shows the grants actually approved, not the requested ones", async () => {
    const { owner, form, call, created } = setup();
    const token = await owner();
    const r = await created({
      name: "Narrow",
      grants: [{ method: "GET", path: "/admin/slides" }],
    });
    await form(token, approvePath(r.id), { grants: "GET /admin", days: "1" });
    const html = await (await call("/admin/manage/", { token })).text();
    expect(html).toContain("Approved, waiting to be claimed");
    expect(html).not.toContain("GET /admin/slides");
  });

  it("a request that waits too long reads as not found", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { poll, created } = setup();
    const r = await created();
    vi.setSystemTime(Date.now() + 31 * 60 * 1000);
    expect((await poll(r.id, r.pollSecret)).status).toBe(404);
  });

  it("without the requests option there are no request routes and no request section", async () => {
    const { call, owner, request } = setup({ requests: false });
    const token = await owner();
    expect((await request({ name: "x" })).status).toBe(401);
    const html = await (await call("/admin/manage/", { token })).text();
    expect(html).not.toContain("Token requests");
  });

  it("the owner can still issue a member token directly while requests are on", async () => {
    const { owner, form } = setup();
    const token = await owner();
    const res = await form(token, "/admin/manage/", {
      name: "Direct",
      days: "1",
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("issued-token");
  });
});
