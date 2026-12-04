import type { Env, MiddlewareHandler } from "hono";
import { bearer } from "../middleware.js";

export function originGuard<E extends Env>(base: string): MiddlewareHandler<E> {
  return async (c, next) => {
    const method = c.req.method;
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      return next();
    }
    if (bearer(c.req.header("Authorization"))) return next();

    const url = new URL(c.req.url);
    const path = url.pathname;
    if (
      path === `${base}/bootstrap` ||
      path === `${base}/token-requests` ||
      path.startsWith(`${base}/token-requests/`)
    ) {
      return next();
    }

    const origin = c.req.header("Origin");
    const crossSite =
      origin !== undefined
        ? origin !== url.origin
        : c.req.header("Sec-Fetch-Site") === "cross-site";
    if (crossSite) return c.json({ error: "cross_origin" }, 403);
    return next();
  };
}
