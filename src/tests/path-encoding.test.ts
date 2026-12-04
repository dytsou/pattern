import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { decideFromClaims, denyStatus } from "../decide.js";
import { patternMiddleware } from "../hono/middleware.js";
import { createPattern } from "../pattern.js";
import type { TokenClaims } from "../types.js";
import { TEST_SECRET } from "./helpers/secret.js";

const claimsFor = (path: string): TokenClaims => ({
  jti: "encoding-check",
  kind: "access",
  grants: [{ method: "GET", path }],
  exp: Math.floor(Date.now() / 1000) + 3600,
  depth: 0,
  maxDepth: 1,
});

describe("encoded path separators", () => {
  it.each([
    "/admin/secret%2Fx",
    "/admin/secret%2fx",
    "/admin/secret%5Cx",
    "/admin/secret%5cx",
  ])("denies %s under a one-segment grant", (path) => {
    expect(decideFromClaims(claimsFor("/admin/*"), "GET", path)).toEqual({
      allow: false,
      reason: "path_not_allowed",
    });
  });

  it("denies an encoded slash under a recursive grant", () => {
    expect(
      decideFromClaims(claimsFor("/admin/**"), "GET", "/admin/a%2Fb").allow,
    ).toBe(false);
  });

  it("still allows percent-encoded ordinary characters", () => {
    expect(
      decideFromClaims(claimsFor("/admin/*"), "GET", "/admin/%73ecret").allow,
    ).toBe(true);
  });

  it("keeps the router and the decision on the same segments", async () => {
    const pattern = await createPattern({ secret: TEST_SECRET });
    const { token } = await pattern.mintRoot({
      grants: [{ method: "GET", path: "/admin/*" }],
      kind: "access",
    });
    const app = new Hono();
    app.use("*", patternMiddleware(pattern));
    let reached = 0;
    app.get("/admin/:id", (c) => {
      reached += 1;
      return c.text(c.req.param("id"));
    });
    const res = await app.request("http://localhost/admin/secret%2Fx", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(403);
    expect(reached).toBe(0);
  });
});

describe("denyStatus", () => {
  it("answers 403 for a valid token that is not allowed here, 401 otherwise", () => {
    expect(denyStatus("path_not_allowed")).toBe(403);
    expect(denyStatus("method_not_allowed")).toBe(403);
    expect(denyStatus("not_delegatable")).toBe(403);
    expect(denyStatus("missing_token")).toBe(401);
    expect(denyStatus("invalid_token")).toBe(401);
    expect(denyStatus("expired")).toBe(401);
    expect(denyStatus("revoked")).toBe(401);
  });
});
