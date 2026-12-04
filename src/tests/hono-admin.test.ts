import { TEST_SECRET } from "./helpers/secret.js";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { patternAdmin } from "../hono/admin/index.js";
import { trimTrailingSlashes } from "../path.js";
import { createPattern } from "../pattern.js";
import { KvTokenStore } from "../store/index.js";
import { FakeKv } from "./helpers/fake-kv.js";

const SECRET = TEST_SECRET;
const ORIGIN = "http://localhost";

function setup(opts: { basePath?: string; fallback?: boolean } = {}) {
  const kv = new FakeKv();
  const base = (opts.basePath ?? "/admin").replace(/\/+$/, "");
  const app = new Hono();
  app.route(
    "/",
    patternAdmin({
      basePath: opts.basePath ?? base,
      secret: () => SECRET,
      store: () => new KvTokenStore(kv, { requireRecord: true }),
      fallback:
        opts.fallback === false
          ? undefined
          : (c, claims) =>
              c.text(`page ${new URL(c.req.url).pathname} for ${claims.name}`),
    }),
  );
  app.get("/", (c) => c.text("public"));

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

  const bootstrap = async (secret = SECRET) =>
    call(`${base}/bootstrap`, {
      ...json({ name: "me", days: 2 }),
      headers: {
        "Content-Type": "application/json",
        "X-Pattern-Secret": secret,
      },
    });
  const owner = async () => {
    const res = await bootstrap();
    return ((await res.json()) as { token: string }).token;
  };
  const issue = async (ownerToken: string, name: string) => {
    const res = await call(`${base}/manage/tokens`, {
      ...json({ name, days: 1 }),
      token: ownerToken,
    });
    return (await res.json()) as {
      token: string;
      jti: string;
      expiresAt: number;
      error?: string;
    };
  };
  return { app, call, json, bootstrap, owner, issue, base };
}

describe("patternAdmin", () => {
  it("bootstrap needs the secret", async () => {
    const { bootstrap } = setup();
    expect((await bootstrap("wrong")).status).toBe(403);
    const ok = await bootstrap();
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toContain("no-store");
  });

  it("owner reaches the console and the management page", async () => {
    const { call, owner } = setup();
    const token = await owner();
    const page = await call("/admin/", { token });
    expect(await page.text()).toBe("page /admin/ for me");
    expect((await call("/admin/manage/", { token })).status).toBe(200);
    const list = (await (
      await call("/admin/manage/tokens", { token })
    ).json()) as {
      self: string;
      tokens: { jti: string; name: string; kind: string }[];
    };
    expect(list.tokens).toEqual([
      expect.objectContaining({
        jti: list.self,
        name: "me",
        kind: "delegation",
      }),
    ]);
  });

  it("member opens the console but nothing under manage", async () => {
    const { call, owner, issue, json } = setup();
    const member = (await issue(await owner(), "ta")).token;
    expect(await (await call("/admin", { token: member })).text()).toBe(
      "page /admin for ta",
    );
    expect(await (await call("/admin/", { token: member })).text()).toBe(
      "page /admin/ for ta",
    );
    expect((await call("/admin/manage/tokens", { token: member })).status).toBe(
      403,
    );
    expect((await call("/admin/other", { token: member })).status).toBe(403);
    const page = await call("/admin/manage/", {
      token: member,
      headers: { Accept: "text/html" },
    });
    expect(page.status).toBe(403);
    expect(await page.text()).toContain("Not allowed");
    const self = await call("/admin/manage/tokens", {
      ...json({ name: "x" }),
      token: member,
    });
    expect(self.status).toBe(403);
  });

  it("revoking one member leaves the others working", async () => {
    const { call, owner, issue } = setup();
    const ownerToken = await owner();
    const a = await issue(ownerToken, "a");
    const b = await issue(ownerToken, "b");
    const res = await call(`/admin/manage/tokens/${a.jti}/revoke`, {
      method: "POST",
      token: ownerToken,
    });
    expect(res.status).toBe(200);
    const denied = await call("/admin/", { token: a.token });
    expect(denied.status).toBe(401);
    expect(await denied.json()).toEqual({ error: "revoked" });
    expect((await call("/admin/", { token: b.token })).status).toBe(200);
    expect(
      (
        await call("/admin/manage/tokens/nope/revoke", {
          method: "POST",
          token: ownerToken,
        })
      ).status,
    ).toBe(404);
  });

  it("rejects tokens signed with the secret but not registered", async () => {
    const { call } = setup();
    const outside = await createPattern({
      secret: SECRET,
      roots: [
        { kind: "access", grants: [{ method: "GET", path: "/admin/**" }] },
      ],
    });
    expect(
      (await call("/admin/", { token: outside.roots[0]!.token })).status,
    ).toBe(401);
  });

  it("member expiry never outlives the owner", async () => {
    const { call, bootstrap, json } = setup();
    const res = await bootstrap();
    const { token, expiresAt } = (await res.json()) as {
      token: string;
      expiresAt: number;
    };
    const issued = await call("/admin/manage/tokens", {
      ...json({ name: "long", days: 300 }),
      token,
    });
    expect(((await issued.json()) as { expiresAt: number }).expiresAt).toBe(
      expiresAt,
    );
    const unnamed = await call("/admin/manage/tokens", {
      ...json({ days: 1 }),
      token,
    });
    expect(unnamed.status).toBe(400);
  });

  it("logs in with a cookie and logs out", async () => {
    const { call, owner } = setup();
    const token = await owner();
    const bad = await call("/admin/login", {
      method: "POST",
      body: new URLSearchParams({ token: "nope" }),
    });
    expect(bad.status).toBe(401);
    expect(await bad.text()).toContain("invalid");
    const login = await call("/admin/login", {
      method: "POST",
      body: new URLSearchParams({ token }),
    });
    expect(login.status).toBe(303);
    const setCookie = login.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toMatch(/pattern_admin=.*HttpOnly.*SameSite=Strict/);
    expect(setCookie).toContain("Path=/admin");
    const cookie = setCookie.split(";")[0]!;
    expect(
      (await call("/admin/", { headers: { Cookie: cookie } })).status,
    ).toBe(200);
    const logout = await call("/admin/logout", { method: "POST" });
    expect(logout.headers.get("Set-Cookie")).toMatch(/pattern_admin=;/);
  });

  it("reports the session to pages outside basePath", async () => {
    const { call, owner, issue } = setup();
    const anon = await call("/admin/session");
    expect(anon.status).toBe(401);
    expect(anon.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await anon.json()).toEqual({
      authenticated: false,
      reason: "missing_token",
    });

    const ownerToken = await owner();
    const asOwner = await call("/admin/session", { token: ownerToken });
    expect(await asOwner.json()).toMatchObject({
      authenticated: true,
      name: "me",
      kind: "delegation",
      canManage: true,
    });

    const member = await issue(ownerToken, "ta");
    const login = await call("/admin/login", {
      method: "POST",
      body: new URLSearchParams({ token: member.token }),
    });
    const cookie = (login.headers.get("Set-Cookie") ?? "").split(";")[0]!;
    const asMember = await call("/admin/session", {
      headers: { Cookie: cookie },
    });
    expect(asMember.status).toBe(200);
    expect(await asMember.json()).toMatchObject({
      authenticated: true,
      name: "ta",
      kind: "access",
      canManage: false,
    });

    await call(`/admin/manage/tokens/${member.jti}/revoke`, {
      method: "POST",
      token: ownerToken,
    });
    const revoked = await call("/admin/session", {
      headers: { Cookie: cookie },
    });
    expect(await revoked.json()).toEqual({
      authenticated: false,
      reason: "revoked",
    });
  });

  it("sends browsers without a token to the login page", async () => {
    const { call } = setup();
    const res = await call("/admin/", { headers: { Accept: "text/html" } });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/admin/login");
    expect((await call("/admin/")).status).toBe(401);
    expect((await call("/admin/login")).status).toBe(200);
  });

  it("leaves routes outside basePath alone", async () => {
    const { call } = setup();
    expect(await (await call("/")).text()).toBe("public");
  });

  it("serves fallback responses whose headers are immutable", async () => {
    const kv = new FakeKv();
    const app = patternAdmin({
      basePath: "/admin",
      secret: () => SECRET,
      store: () => new KvTokenStore(kv, { requireRecord: true }),
      fallback: () => Response.redirect(`${ORIGIN}/admin/index`, 307),
    });
    const boot = await app.request(`${ORIGIN}/admin/bootstrap`, {
      method: "POST",
      headers: { "X-Pattern-Secret": SECRET },
    });
    const { token } = (await boot.json()) as { token: string };
    const res = await app.request(`${ORIGIN}/admin/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(307);
    expect(res.headers.get("Location")).toBe(`${ORIGIN}/admin/index`);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("returns 404 for authorized paths without a fallback", async () => {
    const { call, owner } = setup({ fallback: false });
    expect((await call("/admin/", { token: await owner() })).status).toBe(404);
  });

  it("honours a custom basePath", async () => {
    const { call, owner } = setup({ basePath: "/ops/" });
    const token = await owner();
    expect(await (await call("/ops/", { token })).text()).toBe(
      "page /ops/ for me",
    );
    expect((await call("/admin/", { token })).status).toBe(404);
  });

  it("renders the management page with escaped names and no script", async () => {
    const { call, owner, issue } = setup();
    const token = await owner();
    await issue(token, "<script>alert(1)</script>");
    const page = await (await call("/admin/manage/", { token })).text();
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(page).not.toMatch(/<script/i);
    expect(page).toMatch(/<style id="hono-css">[^<]*--line/);
    expect(page).toContain('action="/admin/manage/revoke"');
  });

  it("issues a member token through the form and shows it once", async () => {
    const { call, owner } = setup();
    const token = await owner();
    const form = (fields: Record<string, string>) => ({
      method: "POST",
      body: new URLSearchParams(fields),
      token,
    });
    const res = await call("/admin/manage/", form({ name: "ta", days: "1" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const html = await res.text();
    const issued = html.match(
      /<textarea[^>]*\breadonly\b[^>]*>([^<]+)<\/textarea>/,
    )?.[1];
    expect(issued).toMatch(/^pat\./);
    expect(html).toMatch(
      /<button[^>]*\bhidden\b[^>]*data-target="issued-token"[^>]*>Copy<\/button>/,
    );
    expect(html).toContain("navigator.clipboard.writeText");
    expect((await call("/admin/", { token: issued })).status).toBe(200);
    const again = await (await call("/admin/manage/", { token })).text();
    expect(again).not.toContain(issued as string);

    const missing = await call("/admin/manage/", form({ name: " " }));
    expect(missing.status).toBe(400);
    expect(await missing.text()).toContain("Enter a name.");
  });

  it("revokes through the form and redirects back", async () => {
    const { call, owner, issue } = setup();
    const token = await owner();
    const member = await issue(token, "ta");
    const res = await call("/admin/manage/revoke", {
      method: "POST",
      body: new URLSearchParams({ jti: member.jti }),
      token,
    });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/admin/manage/");
    expect((await call("/admin/", { token: member.token })).status).toBe(401);
  });

  it("speaks zh-Hant when asked", async () => {
    const app = patternAdmin({
      basePath: "/admin",
      locale: "zh-Hant",
      title: "講者主控台",
      secret: () => SECRET,
      store: () => new KvTokenStore(new FakeKv(), { requireRecord: true }),
    });
    const html = await (await app.request(`${ORIGIN}/admin/login`)).text();
    expect(html).toContain('<html lang="zh-Hant">');
    expect(html).toContain("<h1>講者主控台</h1>");
  });

  it("trims a long run of trailing slashes quickly", () => {
    const started = performance.now();
    expect(trimTrailingSlashes(`/admin${"/".repeat(100_000)}`)).toBe("/admin");
    expect(performance.now() - started).toBeLessThan(50);
  });

  it("rejects an invalid basePath", () => {
    expect(() =>
      patternAdmin({
        basePath: "admin",
        secret: () => TEST_SECRET,
        store: () => new KvTokenStore(new FakeKv()),
      }),
    ).toThrow(/invalid basePath/);
  });
});
