import { type Context, type Env, Hono } from "hono";
import { noStore } from "./http.js";
import { type PatternAdminOptions, resolveConfig } from "./options.js";
import { authRoutes } from "./routes/auth.js";
import { gateRoutes } from "./routes/gate.js";
import { manageRoutes } from "./routes/manage.js";
import { createService } from "./service.js";

export type { AdminLocale } from "./messages.js";
export type { ListableTokenStore, PatternAdminOptions } from "./options.js";

/**
 * A ready-made admin area: token login, owner bootstrap, a management page that
 * issues, lists and revokes member tokens, and an auth gate for everything else
 * under `basePath`.
 *
 * Routes, relative to `basePath`:
 * - `GET /login`, `POST /login`, `POST /logout`: cookie session from a pasted token
 * - `GET /session`: whether the caller may open `basePath` (and `/manage/`), for pages outside it
 * - `POST /bootstrap`: header `X-Pattern-Secret: <secret>`; mints an owner token into the store
 * - `GET /manage/`, `POST /manage/` (issue form), `POST /manage/revoke` (revoke form): owner only
 * - `GET|POST /manage/tokens`, `POST /manage/tokens/:jti/revoke`: the same as JSON, owner only
 * - anything else: allowed by the caller's grants, then `fallback`
 *
 * Registration order matters: public routes, then the gate, then everything it guards.
 */
export function patternAdmin<E extends Env = Env>(
  options: PatternAdminOptions<E>,
): Hono<E> {
  const config = resolveConfig(options);
  const service = createService(config);
  const app = new Hono<E>();

  authRoutes(app, config, service);
  gateRoutes(app, config, service);
  manageRoutes(app, config, service);

  const fallback = async (c: Context<E>) => {
    const s = await service.session(c);
    if (!config.fallback || !s.claims) return c.notFound();
    return noStore(await config.fallback(c, s.claims));
  };
  app.all(config.base, fallback);
  app.all(`${config.base}/*`, fallback);

  return app;
}
