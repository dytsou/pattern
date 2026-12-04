import type { Env, Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { noStore, readForm, readJson, readToken, sameSecret } from "../http.js";
import type { AdminConfig } from "../options.js";
import type { AdminService } from "../service.js";
import { LoginPage } from "../views/login-page.js";

/** Public routes: login, logout, session status, and the secret-guarded owner bootstrap. */
export function authRoutes<E extends Env>(
  app: Hono<E>,
  config: AdminConfig<E>,
  service: AdminService<E>,
) {
  const { base, m, cookie, heading } = config;

  app.get(`${base}/login`, (c) =>
    c.html(<LoginPage m={m} base={base} heading={heading} />),
  );

  app.post(`${base}/login`, async (c) => {
    const refused = await config.guard?.(c, "login");
    if (refused) return refused;
    const token = ((await readForm(c)).token ?? "").trim();
    const { pattern } = await service.session(c);
    const decision = await pattern.decide(token, "GET", base);
    if (!decision.allow) {
      return c.html(
        <LoginPage
          m={m}
          base={base}
          heading={heading}
          reason={decision.reason}
        />,
        401,
      );
    }
    setCookie(c, cookie, token, {
      path: base,
      httpOnly: true,
      secure: new URL(c.req.url).protocol === "https:",
      sameSite: "Strict",
      expires: new Date(decision.claims.exp * 1000),
    });
    return c.redirect(`${base}/`, 303);
  });

  app.post(`${base}/logout`, (c) => {
    deleteCookie(c, cookie, { path: base });
    return c.redirect(`${base}/login`, 303);
  });

  /* Session status for pages outside basePath, which cannot read the HttpOnly
     cookie: same-origin fetch() still sends it here. Never cached. */
  app.get(`${base}/session`, async (c) => {
    const { pattern } = await service.session(c);
    const token = readToken(c, cookie);
    const decision = await pattern.decide(token, "GET", base);
    if (!decision.allow) {
      return noStore(
        c.json({ authenticated: false, reason: decision.reason }, 401),
      );
    }
    const manage = await pattern.decide(token, "GET", `${base}/manage/`);
    const { name, kind, exp } = decision.claims;
    return noStore(
      c.json({
        authenticated: true,
        name,
        kind,
        expiresAt: exp,
        canManage: manage.allow,
      }),
    );
  });

  app.post(`${base}/bootstrap`, async (c) => {
    const refused = await config.guard?.(c, "bootstrap");
    if (refused) return refused;
    const given = c.req.header("X-Pattern-Secret") ?? "";
    if (!(await sameSecret(given, config.secret(c)))) {
      return c.json({ error: "forbidden" }, 403);
    }
    const s = await service.session(c);
    if (config.bootstrap === "once" && (await service.hasActiveOwner(s))) {
      return noStore(c.json({ error: "already_bootstrapped" }, 409));
    }
    const body = await readJson<{ name: string; days: number }>(c);
    const { token, claims } = await service.mintOwner(s, body.name, body.days);
    return noStore(c.json({ token, jti: claims.jti, expiresAt: claims.exp }));
  });
}
