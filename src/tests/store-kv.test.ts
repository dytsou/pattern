import { describe, expect, it } from "vitest";
import { createPattern } from "../pattern.js";
import { KvTokenStore, type KVLike } from "../store/index.js";

/** Fake KV: expiring entries and small list pages, so pagination is exercised. */
class FakeKv implements KVLike {
  readonly entries = new Map<string, { value: string; expiresAt?: number }>();
  now = () => Math.floor(Date.now() / 1000);

  get(key: string, _type: "json"): Promise<unknown> {
    const entry = this.live(key);
    return Promise.resolve(entry ? JSON.parse(entry.value) : null);
  }

  put(
    key: string,
    value: string,
    options?: { expiration?: number; expirationTtl?: number },
  ): Promise<void> {
    const expiresAt =
      options?.expiration ??
      (options?.expirationTtl ? this.now() + options.expirationTtl : undefined);
    this.entries.set(key, { value, expiresAt });
    return Promise.resolve();
  }

  list({ prefix, cursor }: { prefix: string; cursor?: string }) {
    const names = [...this.entries.keys()]
      .filter((k) => k.startsWith(prefix) && this.live(k))
      .sort();
    const start = cursor ? Number(cursor) : 0;
    const keys = names.slice(start, start + 2).map((name) => ({ name }));
    const next = start + 2;
    return Promise.resolve(
      next < names.length
        ? { keys, list_complete: false as const, cursor: String(next) }
        : { keys, list_complete: true as const },
    );
  }

  private live(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== undefined && entry.expiresAt <= this.now())
      return undefined;
    return entry;
  }
}

const root = {
  name: "root",
  kind: "delegation" as const,
  grants: [{ method: "GET" as const, path: "/**" }],
  maxDepth: 5,
};

async function setup(options?: { requireRecord?: boolean }) {
  const kv = new FakeKv();
  const store = new KvTokenStore(kv, options);
  const p = await createPattern({ secret: "s", store, roots: [root] });
  return { kv, store, p, root: p.roots[0]! };
}

describe("KvTokenStore", () => {
  it("records name and grants for each issued token", async () => {
    const { store, p, root } = await setup();
    const child = await p.issue({
      parent: root.token,
      name: "ta",
      grants: [{ method: "GET", path: "/admin/**" }],
      expiresAt: root.claims.exp - 1,
    });
    expect(child.ok).toBe(true);
    if (!child.ok) return;
    expect(await store.get(child.claims.jti)).toMatchObject({
      jti: child.claims.jti,
      parentJti: root.claims.jti,
      name: "ta",
      kind: "access",
      grants: [{ method: "GET", path: "/admin/**" }],
    });
  });

  it("revokes one token without touching its siblings", async () => {
    const { p, root } = await setup();
    const issue = (name: string) =>
      p.issue({
        parent: root.token,
        name,
        grants: [{ method: "GET", path: "/x" }],
        expiresAt: root.claims.exp - 1,
      });
    const a = await issue("a");
    const b = await issue("b");
    if (!a.ok || !b.ok) throw new Error("issue failed");
    await p.revoke(a.claims.jti, { cascade: false });
    const da = await p.decide(a.token, "GET", "/x");
    expect(da).toEqual({ allow: false, reason: "revoked" });
    expect((await p.decide(b.token, "GET", "/x")).allow).toBe(true);
  });

  it("cascades through grandchildren", async () => {
    const { p, root } = await setup();
    const mid = await p.issue({
      parent: root.token,
      kind: "delegation",
      grants: [{ method: "GET", path: "/api/**" }],
      expiresAt: root.claims.exp - 1,
    });
    if (!mid.ok) throw new Error(mid.reason);
    const leaves = await Promise.all(
      ["a", "b", "c"].map((name) =>
        p.issue({
          parent: mid.token,
          name,
          grants: [{ method: "GET", path: "/api/docs" }],
          expiresAt: root.claims.exp - 2,
        }),
      ),
    );
    await p.revoke(mid.claims.jti);
    for (const leaf of leaves) {
      if (!leaf.ok) throw new Error(leaf.reason);
      expect((await p.decide(leaf.token, "GET", "/api/docs")).allow).toBe(
        false,
      );
    }
    expect((await p.decide(root.token, "GET", "/api/docs")).allow).toBe(true);
  });

  it("lists every record across pages, revoked ones flagged", async () => {
    const { store, p, root } = await setup();
    const jtis = [root.claims.jti];
    for (const name of ["a", "b", "c", "d"]) {
      const child = await p.issue({
        parent: root.token,
        name,
        grants: [{ method: "GET", path: "/x" }],
        expiresAt: root.claims.exp - 1,
      });
      if (!child.ok) throw new Error(child.reason);
      jtis.push(child.claims.jti);
    }
    await p.revoke(jtis[1]!, { cascade: false });
    const listed = await store.list();
    expect(listed.map((r) => r.jti).sort()).toEqual([...jtis].sort());
    expect(listed.filter((r) => r.revokedAt).map((r) => r.jti)).toEqual([
      jtis[1],
    ]);
  });

  it("requireRecord rejects tokens minted outside the store", async () => {
    const { p } = await setup({ requireRecord: true });
    const outside = await createPattern({ secret: "s", roots: [root] });
    const d = await p.decide(outside.roots[0]!.token, "GET", "/x");
    expect(d).toEqual({ allow: false, reason: "revoked" });
  });

  it("without requireRecord, unknown tokens pass until revoked", async () => {
    const { p } = await setup();
    const outside = await createPattern({ secret: "s", roots: [root] });
    const token = outside.roots[0]!.token;
    expect((await p.decide(token, "GET", "/x")).allow).toBe(true);
    await p.revoke(outside.roots[0]!.claims.jti);
    expect((await p.decide(token, "GET", "/x")).allow).toBe(false);
  });

  it("expires KV entries with the token", async () => {
    const { kv, store, p, root } = await setup();
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const child = await p.issue({
      parent: root.token,
      grants: [{ method: "GET", path: "/x" }],
      expiresAt: exp,
    });
    if (!child.ok) throw new Error(child.reason);
    expect(kv.entries.get(`pattern:tok:${child.claims.jti}`)?.expiresAt).toBe(
      exp,
    );
    kv.now = () => exp;
    expect(await store.get(child.claims.jti)).toBeNull();
  });

  it("keeps apps apart with a prefix", async () => {
    const kv = new FakeKv();
    const a = new KvTokenStore(kv, { prefix: "a:" });
    const b = new KvTokenStore(kv, { prefix: "b:" });
    await createPattern({ secret: "s", store: a, roots: [root] });
    expect(await a.list()).toHaveLength(1);
    expect(await b.list()).toHaveLength(0);
  });
});
