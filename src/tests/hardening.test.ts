import { describe, expect, it } from "vitest";
import { createPattern } from "../pattern.js";
import { signToken, verifyToken } from "../token.js";
import type { TokenClaims } from "../types.js";
import { OTHER_SECRET, TEST_SECRET } from "./helpers/secret.js";

const GET_ALL = [{ method: "GET" as const, path: "/**" }];
const inHour = () => Math.floor(Date.now() / 1000) + 3600;
const YEAR = 60 * 60 * 24 * 365;

describe("secret length", () => {
  it("refuses a secret shorter than 32 bytes", async () => {
    await expect(createPattern({ secret: "short" })).rejects.toThrow(
      /at least 32 bytes/,
    );
  });

  it("counts UTF-8 bytes, not characters", async () => {
    await expect(createPattern({ secret: "é".repeat(15) })).rejects.toThrow(
      /at least 32 bytes/,
    );
    await expect(
      createPattern({ secret: "é".repeat(16) }),
    ).resolves.toBeDefined();
  });

  it("applies the same bound to previousSecrets", async () => {
    await expect(
      createPattern({ secret: TEST_SECRET, previousSecrets: ["short"] }),
    ).rejects.toThrow(/previousSecrets entry/);
  });
});

describe("secret rotation", () => {
  it("verifies tokens signed with a previous secret", async () => {
    const old = await createPattern({ secret: OTHER_SECRET });
    const { token } = await old.mintRoot({ grants: GET_ALL, kind: "access" });
    const rotated = await createPattern({
      secret: TEST_SECRET,
      previousSecrets: [OTHER_SECRET],
    });
    expect((await rotated.verify(token)).ok).toBe(true);
  });

  it("stops accepting old tokens once the previous secret is removed", async () => {
    const old = await createPattern({ secret: OTHER_SECRET });
    const { token } = await old.mintRoot({ grants: GET_ALL, kind: "access" });
    const current = await createPattern({ secret: TEST_SECRET });
    expect(await current.verify(token)).toEqual({
      ok: false,
      reason: "invalid_token",
    });
  });

  it("signs new tokens with the current secret", async () => {
    const rotated = await createPattern({
      secret: TEST_SECRET,
      previousSecrets: [OTHER_SECRET],
    });
    const { token } = await rotated.mintRoot({
      grants: GET_ALL,
      kind: "access",
    });
    const current = await createPattern({ secret: TEST_SECRET });
    expect((await current.verify(token)).ok).toBe(true);
  });

  it("issues a child of an old-secret parent, signed with the current secret", async () => {
    const old = await createPattern({
      secret: OTHER_SECRET,
      roots: [{ grants: GET_ALL, kind: "delegation" }],
    });
    const rotated = await createPattern({
      secret: TEST_SECRET,
      previousSecrets: [OTHER_SECRET],
    });
    const child = await rotated.issue({
      parent: old.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
    });
    expect(child.ok).toBe(true);
    if (!child.ok) throw new Error(child.reason);
    const current = await createPattern({ secret: TEST_SECRET });
    expect((await current.verify(child.token)).ok).toBe(true);
  });

  it("verifyToken accepts a token signed by any key in the list, and none for an empty list", async () => {
    const claims: TokenClaims = {
      jti: "rotation-check",
      kind: "access",
      grants: GET_ALL,
      exp: inHour(),
      depth: 0,
      maxDepth: 1,
    };
    const token = await signToken(claims, OTHER_SECRET);
    expect((await verifyToken(token, [TEST_SECRET, OTHER_SECRET])).ok).toBe(
      true,
    );
    expect((await verifyToken(token, [TEST_SECRET])).ok).toBe(false);
    expect((await verifyToken(token, [])).ok).toBe(false);
  });
});

describe("audience", () => {
  it("rejects a token minted for another audience", async () => {
    const a = await createPattern({ secret: TEST_SECRET, audience: "app-a" });
    const b = await createPattern({ secret: TEST_SECRET, audience: "app-b" });
    const { token } = await a.mintRoot({ grants: GET_ALL, kind: "access" });
    expect(await b.verify(token)).toEqual({
      ok: false,
      reason: "invalid_token",
    });
    expect((await a.verify(token)).ok).toBe(true);
  });

  it("rejects a token without an audience when the verifier expects one", async () => {
    const plain = await createPattern({ secret: TEST_SECRET });
    const { token } = await plain.mintRoot({ grants: GET_ALL, kind: "access" });
    const scoped = await createPattern({
      secret: TEST_SECRET,
      audience: "app-a",
    });
    expect((await scoped.verify(token)).ok).toBe(false);
  });

  it("accepts any audience when none is configured", async () => {
    const scoped = await createPattern({
      secret: TEST_SECRET,
      audience: "app-a",
    });
    const { token } = await scoped.mintRoot({
      grants: GET_ALL,
      kind: "access",
    });
    const plain = await createPattern({ secret: TEST_SECRET });
    expect((await plain.verify(token)).ok).toBe(true);
  });

  it("children inherit the audience, and an issuer needs a matching parent", async () => {
    const a = await createPattern({
      secret: TEST_SECRET,
      audience: "app-a",
      roots: [{ grants: GET_ALL, kind: "delegation" }],
    });
    const child = await a.issue({
      parent: a.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
    });
    expect(child).toMatchObject({ ok: true, claims: { aud: "app-a" } });

    const b = await createPattern({ secret: TEST_SECRET, audience: "app-b" });
    const crossed = await b.issue({
      parent: a.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
    });
    expect(crossed).toMatchObject({ ok: false, reason: "invalid_token" });
  });

  it("refuses an empty audience", async () => {
    await expect(
      createPattern({ secret: TEST_SECRET, audience: "" }),
    ).rejects.toThrow(/audience must not be empty/);
  });
});

describe("root lifetime", () => {
  it("defaults a root token to one year", async () => {
    const p = await createPattern({ secret: TEST_SECRET });
    const { claims } = await p.mintRoot({ grants: GET_ALL });
    const now = Math.floor(Date.now() / 1000);
    expect(claims.exp - now).toBeGreaterThan(YEAR - 5);
    expect(claims.exp - now).toBeLessThanOrEqual(YEAR);
  });
});

describe("depth limit", () => {
  it("a child cannot raise the depth limit its parent was given", async () => {
    const p = await createPattern({ secret: TEST_SECRET });
    const root = await p.mintRoot({
      grants: GET_ALL,
      kind: "delegation",
      maxDepth: 2,
    });
    const child = await p.issue({
      parent: root.token,
      kind: "delegation",
      grants: GET_ALL,
      expiresAt: inHour(),
      maxDepth: 10,
    });
    expect(child).toMatchObject({ ok: true, claims: { maxDepth: 2 } });
  });

  it("delegation chains stop at the root's depth limit", async () => {
    const p = await createPattern({ secret: TEST_SECRET });
    const root = await p.mintRoot({
      grants: GET_ALL,
      kind: "delegation",
      maxDepth: 2,
    });
    let token = root.token;
    const depths: number[] = [];
    for (let i = 0; i < 6; i++) {
      const next = await p.issue({
        parent: token,
        kind: "delegation",
        grants: GET_ALL,
        expiresAt: inHour(),
      });
      if (!next.ok) {
        expect(next.reason).toBe("depth_exceeded");
        break;
      }
      depths.push(next.claims.depth);
      token = next.token;
    }
    expect(depths).toEqual([1]);
  });
});

describe("issue input", () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses a non-finite expiry (%s)",
    async (expiresAt) => {
      const p = await createPattern({
        secret: TEST_SECRET,
        roots: [{ grants: GET_ALL, kind: "delegation" }],
      });
      const r = await p.issue({
        parent: p.roots[0]!.token,
        grants: GET_ALL,
        expiresAt,
      });
      expect(r).toMatchObject({ ok: false, reason: "invalid_expiry" });
    },
  );

  it.each([-1, 1.5])("refuses a maxDepth of %s", async (maxDepth) => {
    const p = await createPattern({
      secret: TEST_SECRET,
      roots: [{ grants: GET_ALL, kind: "delegation" }],
    });
    const r = await p.issue({
      parent: p.roots[0]!.token,
      grants: GET_ALL,
      expiresAt: inHour(),
      maxDepth,
    });
    expect(r).toMatchObject({ ok: false, reason: "invalid_max_depth" });
  });
});
