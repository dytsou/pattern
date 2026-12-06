import { type Context, type Env, Hono } from "hono";
import { noStore } from "./http.js";
import { type PatternAdminOptions, resolveConfig } from "./options.js";
import { originGuard } from "./origin.js";
import { authRoutes } from "./routes/auth.js";
import { gateRoutes } from "./routes/gate.js";
import { manageRoutes } from "./routes/manage.js";
import { requestRoutes } from "./routes/requests.js";
import { createService } from "./service.js";

export type { AdminLocale } from "./messages.js";
export type {
  GuardAction,
  ListableTokenStore,
  PatternAdminOptions,
} from "./options.js";
export { adminRoles } from "./roles-config.js";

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
 * - with `requests` set: `POST /token-requests` asks for a token (no auth); `GET /token-requests/:id`
 *   with `Authorization: Bearer <pollSecret>` claims it once it is approved; `POST /manage/requests/:id/approve`
 *   and `/deny` decide it (owner only, from the management page)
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

  app.use(config.base, originGuard<E>(config.base));
  app.use(`${config.base}/*`, originGuard<E>(config.base));

  authRoutes(app, config, service);
  if (config.requests) requestRoutes(app, config, service, config.requests);
  gateRoutes(app, config, service);
  manageRoutes(app, config, service, config.requests);

  const fallback = async (c: Context<E>) => {
    const s = await service.session(c);
    if (!config.fallback || !s.claims) return c.notFound();
    return noStore(await config.fallback(c, s.claims));
  };
  app.all(config.base, fallback);
  app.all(`${config.base}/*`, fallback);

  return app;
}
