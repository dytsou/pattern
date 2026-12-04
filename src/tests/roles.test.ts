import { TEST_SECRET } from "./helpers/secret.js";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { patternAdmin } from "../hono/admin/index.js";
import { createPattern } from "../pattern.js";
import { KvTokenStore, MemoryTokenStore } from "../store/index.js";
import { verifyToken } from "../token.js";
import type { Grant, Roles } from "../types.js";
import { FakeKv } from "./helpers/fake-kv.js";

const SECRET = TEST_SECRET;
const now = () => Math.floor(Date.now() / 1000);

describe("roles", () => {
  it("resolves grants on verify, so editing a role reaches existing tokens", async () => {
    const store = new MemoryTokenStore();
    const roles: Roles = {
      lead: {
        grants: [{ method: "GET", path: "/talks/**" }],
        delegatable: [{ method: "GET", path: "/talks/*" }],
      },
      speaker: { grants: [{ method: "GET", path: "/talks/a" }] },
    };
    const p1 = await createPattern({ secret: SECRET, store, roles });
    const lead = await p1.mintRoot({ role: "lead", maxDepth: 2 });
    const child = await p1.issue({
      parent: lead.token,
      role: "speaker",
      expiresAt: now() + 60,
    });
    expect(child.ok).toBe(true);
    if (!child.ok) return;
    expect(await p1.decide(child.token, "GET", "/talks/b")).toMatchObject({
      allow: false,
    });

    // The signed token carries no grants of its own.
    const raw = await verifyToken(child.token, SECRET);
    expect(raw.ok && raw.claims).toMatchObject({ role: "speaker", grants: [] });

    // Same secret and store, new role config: the old token follows it.
    const p2 = await createPattern({
      secret: SECRET,
      store,
      roles: {
        ...roles,
        speaker: { grants: [{ method: "GET", path: "/talks/b" }] },
      },
    });
    expect(await p2.decide(child.token, "GET", "/talks/b")).toMatchObject({
      allow: true,
    });
    expect(await p2.decide(child.token, "GET", "/talks/a")).toMatchObject({
      allow: false,
    });
  });

  it("fails closed when the role is missing", async () => {
    const roles: Roles = { r: { grants: [{ method: "GET", path: "/x" }] } };
    const p1 = await createPattern({ secret: SECRET, roles });
    const { token } = await p1.mintRoot({ role: "r", kind: "access" });
    const p2 = await createPattern({ secret: SECRET, store: p1.store });
    expect(await p2.decide(token, "GET", "/x")).toEqual({
      allow: false,
      reason: "invalid_token",
    });
    await expect(p1.mintRoot({ role: "__proto__" })).rejects.toThrow();
  });

  it("checks a role child against the parent when issued", async () => {
    const p = await createPattern({
      secret: SECRET,
      roles: {
        boss: { grants: [{ method: "GET", path: "/a/**" }] },
        wide: { grants: [{ method: "GET", path: "/**" }] },
      },
    });
    const boss = await p.mintRoot({ role: "boss" });
    const wide = await p.issue({
      parent: boss.token,
      role: "wide",
      expiresAt: now() + 60,
    });
    expect(wide).toEqual({ ok: false, reason: "role_denied" });
    // Unknown and over-scope role children look the same to the caller.
    const unknown = await p.issue({
      parent: boss.token,
      role: "nope",
      expiresAt: now() + 60,
    });
    expect(unknown).toEqual({ ok: false, reason: "role_denied" });
  });

  it("returns the same claims from issue as mintRoot does", async () => {
    const p = await createPattern({
      secret: SECRET,
      roles: { speaker: { grants: [{ method: "GET", path: "/talks/a" }] } },
    });
    const lead = await p.mintRoot({
      kind: "delegation",
      grants: [{ method: "GET", path: "/**" }],
      maxDepth: 3,
    });
    const child = await p.issue({
      parent: lead.token,
      role: "speaker",
      expiresAt: now() + 60,
    });
    expect(child.ok && child.claims.grants).toEqual([
      { method: "GET", path: "/talks/a" },
    ]);
    expect(
      await p.decide(child.ok ? child.token : "", "GET", "/talks/a"),
    ).toMatchObject({ allow: true });
  });

  it("does not let a role child take grants or delegatable from the caller", async () => {
    const p = await createPattern({
      secret: SECRET,
      roles: { lead: { grants: [{ method: "GET", path: "/talks/**" }] } },
    });
    const lead = await p.mintRoot({ role: "lead", maxDepth: 3 });
    const withGrants = {
      parent: lead.token,
      role: "lead",
      grants: [{ method: "GET", path: "/talks/a" }],
      expiresAt: now() + 60,
    } as unknown as Parameters<typeof p.issue>[0];
    await expect(p.issue(withGrants)).rejects.toThrow();
    await expect(
      p.mintRoot({
        role: "lead",
        grants: [{ method: "GET", path: "/x" }],
      } as never),
    ).rejects.toThrow();
  });

  it("refuses a role delegatable wider than the parent, with no diff", async () => {
    const p = await createPattern({
      secret: SECRET,
      roles: {
        boss: {
          grants: [{ method: "GET", path: "/**" }],
          delegatable: [{ method: "GET", path: "/a/**" }],
        },
        helper: {
          grants: [{ method: "GET", path: "/a/x" }],
          delegatable: [{ method: "GET", path: "/**" }],
        },
      },
    });
    const boss = await p.mintRoot({ role: "boss", maxDepth: 4 });
    const helper = await p.issue({
      parent: boss.token,
      role: "helper",
      kind: "delegation",
      expiresAt: now() + 60,
    });
    expect(helper).toEqual({ ok: false, reason: "role_denied" });
  });

  it("reports a non-role child without grants as missing_grants", async () => {
    const p = await createPattern({
      secret: SECRET,
      roots: [{ grants: [{ method: "GET", path: "/**" }], maxDepth: 3 }],
    });
    const root = p.roots[0]!;
    const r = await p.issue({
      parent: root.token,
      expiresAt: now() + 60,
    } as unknown as Parameters<typeof p.issue>[0]);
    expect(r).toEqual({ ok: false, reason: "missing_grants" });
  });

  it("checks the parent before it looks up the role name", async () => {
    const p = await createPattern({
      secret: SECRET,
      roles: { speaker: { grants: [{ method: "GET", path: "/talks/a" }] } },
    });
    const access = await p.mintRoot({
      role: "speaker",
      kind: "access",
      maxDepth: 3,
    });
    // Access token cannot issue: the reason is the same whether or not the role exists.
    expect(
      await p.issue({
        parent: access.token,
        role: "speaker",
        expiresAt: now() + 60,
      }),
    ).toEqual({ ok: false, reason: "not_delegatable" });
    expect(
      await p.issue({
        parent: access.token,
        role: "nope",
        expiresAt: now() + 60,
      }),
    ).toEqual({ ok: false, reason: "not_delegatable" });
  });

  it("treats a malformed role definition as unknown, never as a crash", async () => {
    const roles = { bad: { grants: [{ method: "GET", path: "/x" }] } } as Roles;
    const p1 = await createPattern({ secret: SECRET, roles });
    const { token } = await p1.mintRoot({ role: "bad", kind: "access" });
    const broken = { bad: {} } as unknown as Roles;
    const p2 = await createPattern({
      secret: SECRET,
      store: p1.store,
      roles: broken,
    });
    expect(await p2.decide(token, "GET", "/x")).toEqual({
      allow: false,
      reason: "invalid_token",
    });
  });

  it("refuses a role name that is not a string", async () => {
    const p = await createPattern({
      secret: SECRET,
      roles: {
        lead: {
          grants: [{ method: "GET", path: "/**" }],
          delegatable: [{ method: "GET", path: "/**" }],
        },
      },
    });
    const lead = await p.mintRoot({ role: "lead", maxDepth: 3 });
    const r = await p.issue({
      parent: lead.token,
      role: ["lead"] as unknown as string,
      expiresAt: now() + 60,
    });
    expect(r).toEqual({ ok: false, reason: "role_denied" });
  });

  it("a role child that outlives its parent reads as role_denied, like an unknown role", async () => {
    const p = await createPattern({
      secret: SECRET,
      roles: {
        lead: {
          grants: [{ method: "GET", path: "/**" }],
          delegatable: [{ method: "GET", path: "/**" }],
        },
        speaker: { grants: [{ method: "GET", path: "/a" }] },
      },
    });
    const lead = await p.mintRoot({
      role: "lead",
      maxDepth: 3,
      exp: now() + 3600,
    });
    const tooLong = await p.issue({
      parent: lead.token,
      role: "speaker",
      expiresAt: now() + 7200,
    });
    expect(tooLong).toEqual({ ok: false, reason: "role_denied" });
    // A plain child with the same lifetime still gets the specific reason.
    const plainLong = await p.issue({
      parent: lead.token,
      grants: [{ method: "GET", path: "/a" }],
      expiresAt: now() + 7200,
    });
    expect(plainLong).toMatchObject({
      ok: false,
      reason: "expiry_exceeds_parent",
    });
  });
});

describe("patternAdmin roles", () => {
  const app = (kv: FakeKv, member: Grant[]) => {
    const a = new Hono();
    a.route(
      "/",
      patternAdmin({
        basePath: "/admin",
        secret: () => SECRET,
        store: () => new KvTokenStore(kv, { requireRecord: true }),
        member: { grants: member },
        fallback: (c) => c.text("ok"),
      }),
    );
    return a;
  };

  it("applies changed member grants without re-bootstrap or reissue", async () => {
    const kv = new FakeKv();
    const before = app(kv, [{ method: "GET", path: "/admin" }]);
    const boot = await before.request("http://localhost/admin/bootstrap", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pattern-Secret": SECRET,
      },
      body: JSON.stringify({ name: "owner" }),
    });
    const owner = ((await boot.json()) as { token: string }).token;
    const issued = await before.request(
      "http://localhost/admin/manage/tokens",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${owner}`,
        },
        body: JSON.stringify({ name: "speaker" }),
      },
    );
    const member = ((await issued.json()) as { token: string }).token;
    const get = (a: Hono, path: string, token: string) =>
      a.request(`http://localhost${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    expect((await get(before, "/admin/slides", member)).status).toBe(403);

    // Redeploy with a wider member role.
    const after = app(kv, [
      { method: "GET", path: "/admin" },
      { method: "GET", path: "/admin/slides" },
    ]);
    expect((await get(after, "/admin/slides", member)).status).toBe(200);

    // The old owner token can issue members under the new role too.
    const again = await after.request("http://localhost/admin/manage/tokens", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${owner}`,
      },
      body: JSON.stringify({ name: "speaker 2" }),
    });
    expect(again.status).toBe(200);

    const list = (await (
      await get(after, "/admin/manage/tokens", owner)
    ).json()) as {
      tokens: { name: string; grants: Grant[]; delegatable?: Grant[] }[];
    };
    const widened = [
      { method: "GET", path: "/admin" },
      { method: "GET", path: "/admin/slides" },
    ];
    expect(list.tokens.find((t) => t.name === "speaker")?.grants).toEqual(
      widened,
    );
    // The owner role delegates the member grants, so the listing shows them too.
    expect(list.tokens.find((t) => t.name === "owner")?.delegatable).toEqual(
      widened,
    );
  });
});
