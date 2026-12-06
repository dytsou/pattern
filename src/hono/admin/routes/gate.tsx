import type { Context, Env, Hono } from "hono";
import { denyStatus } from "../../../decide.js";
import type { HttpMethod } from "../../../types.js";
import { readToken } from "../http.js";
import type { AdminConfig } from "../options.js";
import type { AdminService } from "../service.js";
import { ForbiddenPage } from "../views/forbidden-page.js";

/**
 * Lets a request through only when its token (Bearer header or login cookie)
 * grants this method and path. Browsers get the login or forbidden page;
 * API clients get JSON.
 */
export function gateRoutes<E extends Env>(
  app: Hono<E>,
  config: AdminConfig<E>,
  service: AdminService<E>,
): void {
  const { base, m, cookie } = config;

  const gate = async (c: Context<E>, next: () => Promise<void>) => {
    const s = await service.session(c);
    const token = readToken(c, cookie);
    const path = new URL(c.req.url).pathname;
    const method = c.req.method.toUpperCase() as HttpMethod;
    const decision = await s.pattern.decide(token, method, path);
    if (decision.allow) {
      s.token = token;
      s.claims = decision.claims;
      return next();
    }
    const wantsHtml =
      c.req.method === "GET" && c.req.header("Accept")?.includes("text/html");
    const forbidden =
      decision.reason === "method_not_allowed" ||
      decision.reason === "path_not_allowed";
    if (wantsHtml && forbidden) {
      return c.html(<ForbiddenPage ctx={{ m, base }} />, 403);
    }
    if (wantsHtml) return c.redirect(`${base}/login`, 303);
    return c.json({ error: decision.reason }, denyStatus(decision.reason));
  };

  app.use(base, gate);
  app.use(`${base}/*`, gate);
}
