import { type Context, type Env, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createPattern, type Pattern } from "../pattern.js";
import type { TokenRecord, TokenStore } from "../store/types.js";
import type { Grant, HttpMethod, TokenClaims } from "../types.js";
import { type AdminLocale, adminMessages } from "./admin-messages.js";
import { forbiddenPage, loginPage, managePage } from "./admin-pages.js";
import { bearer } from "./middleware.js";

/** A store the management page can list. `KvTokenStore` and `MemoryTokenStore` qualify. */
export type ListableTokenStore = TokenStore & {
  list(): TokenRecord[] | Promise<TokenRecord[]>;
};

export interface PatternAdminOptions<E extends Env = Env> {
  /** Where the admin area lives, e.g. `/admin`. No trailing slash. */
  basePath: string;
  secret: (c: Context<E>) => string;
  /** Use a store with `requireRecord` (e.g. `KvTokenStore`) so revoking a record disables the token. */
  store: (c: Context<E>) => ListableTokenStore;
  /** Serves authorized requests the admin app does not handle itself (e.g. `env.ASSETS.fetch`). */
  fallback?: (
    c: Context<E>,
    claims: TokenClaims,
  ) => Response | Promise<Response>;
  /** Owner tokens are minted by bootstrap. Default: GET and POST on `<base>/**`, 365 days. */
  owner?: { grants?: Grant[]; days?: number };
  /** Member tokens are issued from the management page. Default: GET `<base>` only, 30 days. */
  member?: { grants?: Grant[]; days?: number };
  /** Cookie that carries the token after login. Default `pattern_admin`. */
  cookieName?: string;
  /** Interface language. Default `en`. */
  locale?: AdminLocale;
  /** Heading on the login page. */
  title?: string;
}

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

/**
 * A ready-made admin area: token login, owner bootstrap, a management page that
 * issues, lists and revokes member tokens, and an auth gate for everything else
 * under `basePath`.
 *
 * Routes, relative to `basePath`:
 * - `GET /login`, `POST /login`, `POST /logout`: cookie session from a pasted token
 * - `POST /bootstrap`: header `X-Pattern-Secret: <secret>`; mints an owner token into the store
 * - `GET /manage/`, `GET|POST /manage/tokens`, `POST /manage/tokens/:jti/revoke`: owner only
 * - anything else: allowed by the caller's grants, then `fallback`
 */
export function patternAdmin<E extends Env = Env>(
  options: PatternAdminOptions<E>,
): Hono<E> {
  const base = normalizeBase(options.basePath);
  const m = adminMessages[options.locale ?? "en"];
  const cookie = options.cookieName ?? "pattern_admin";
  const title = options.title ?? m.loginHeading;
  const memberGrants: Grant[] = options.member?.grants ?? [
    { method: "GET", path: base },
  ];
  const ownerGrants: Grant[] = options.owner?.grants ?? [
    { method: "GET", path: `${base}/**` },
    { method: "POST", path: `${base}/**` },
  ];
  const ownerDays = options.owner?.days ?? 365;
  const memberDays = options.member?.days ?? 30;

  type Session = {
    pattern: Pattern;
    store: ListableTokenStore;
    token?: string;
    claims?: TokenClaims;
  };
  const sessions = new WeakMap<Request, Session>();
  const session = async (c: Context<E>) => {
    let s = sessions.get(c.req.raw);
    if (!s) {
      const store = options.store(c);
      s = {
        store,
        pattern: await createPattern({ secret: options.secret(c), store }),
      };
      sessions.set(c.req.raw, s);
    }
    return s;
  };
  /* Copy first: responses from fetch() (e.g. ASSETS) have immutable headers. */
  const noStore = (res: Response) => {
    const headers = new Headers(res.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  };

  const app = new Hono<E>();

  app.get(`${base}/login`, (c) => c.html(loginPage(m, base, title)));

  app.post(`${base}/login`, async (c) => {
    const form = await c.req.formData();
    const token = String(form.get("token") ?? "").trim();
    const { pattern } = await session(c);
    const decision = await pattern.decide(token, "GET", base);
    if (!decision.allow) {
      return c.html(loginPage(m, base, title, decision.reason), 401);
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

  app.post(`${base}/bootstrap`, async (c) => {
    const given = c.req.header("X-Pattern-Secret") ?? "";
    if (!(await sameSecret(given, options.secret(c)))) {
      return c.json({ error: "forbidden" }, 403);
    }
    const body = await readJson<{ name?: string; days?: number }>(c);
    const { pattern } = await session(c);
    const { token, claims } = await pattern.mintRoot({
      name: body.name?.trim() || "owner",
      kind: "delegation",
      grants: ownerGrants,
      delegatable: memberGrants,
      exp: now() + clampDays(body.days, ownerDays) * DAY,
      maxDepth: 1,
    });
    return noStore(c.json({ token, jti: claims.jti, expiresAt: claims.exp }));
  });

  const gate = async (c: Context<E>, next: () => Promise<void>) => {
    const s = await session(c);
    const token =
      bearer(c.req.header("Authorization")) ?? getCookie(c, cookie) ?? "";
    const path = new URL(c.req.url).pathname;
    const decision = await s.pattern.decide(
      token,
      c.req.method.toUpperCase() as HttpMethod,
      path,
    );
    if (!decision.allow) {
      const wantsHtml =
        c.req.method === "GET" && c.req.header("Accept")?.includes("text/html");
      const forbidden =
        decision.reason === "method_not_allowed" ||
        decision.reason === "path_not_allowed";
      if (wantsHtml && forbidden) return c.html(forbiddenPage(m, base), 403);
      if (wantsHtml) return c.redirect(`${base}/login`, 303);
      return c.json({ error: decision.reason }, forbidden ? 403 : 401);
    }
    s.token = token;
    s.claims = decision.claims;
    await next();
  };
  app.use(base, gate);
  app.use(`${base}/*`, gate);

  app.get(`${base}/manage`, (c) => c.redirect(`${base}/manage/`, 308));
  app.get(`${base}/manage/`, (c) =>
    noStore(c.html(managePage(m, base, memberDays))),
  );

  app.get(`${base}/manage/tokens`, async (c) => {
    const s = await session(c);
    const records = [...(await s.store.list())];
    records.sort((a, b) => b.expiresAt - a.expiresAt);
    return noStore(c.json({ self: s.claims?.jti, tokens: records }));
  });

  app.post(`${base}/manage/tokens`, async (c) => {
    const s = await session(c);
    const body = await readJson<{ name?: string; days?: number }>(c);
    const name = body.name?.trim();
    if (!name) return c.json({ error: "name_required" }, 400);
    const parentExp = s.claims?.exp ?? 0;
    const expiresAt = Math.min(
      now() + clampDays(body.days, memberDays) * DAY,
      parentExp,
    );
    const issued = await s.pattern.issue({
      parent: s.token ?? "",
      name,
      kind: "access",
      grants: memberGrants,
      expiresAt,
    });
    if (!issued.ok) return c.json({ error: issued.reason }, 400);
    return noStore(
      c.json({ token: issued.token, jti: issued.claims.jti, expiresAt }),
    );
  });

  app.post(`${base}/manage/tokens/:jti/revoke`, async (c) => {
    const s = await session(c);
    const jti = c.req.param("jti");
    if (!(await s.store.get(jti))) return c.json({ error: "not_found" }, 404);
    await s.pattern.revoke(jti, { cascade: true });
    return c.json({ revoked: jti });
  });

  const fallback = async (c: Context<E>) => {
    const s = await session(c);
    if (!options.fallback || !s.claims) return c.notFound();
    return noStore(await options.fallback(c, s.claims));
  };
  app.all(base, fallback);
  app.all(`${base}/*`, fallback);

  return app;
}

function normalizeBase(path: string) {
  const base = path.replace(/\/+$/, "");
  if (!/^\/[A-Za-z0-9._~\-/]*$/.test(base) || base === "") {
    throw new Error(`patternAdmin: invalid basePath "${path}"`);
  }
  return base;
}

function clampDays(value: unknown, fallback: number) {
  const days =
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(Math.max(days, 1 / 24), 3650);
}

async function readJson<T>(c: Context): Promise<Partial<T>> {
  const body = await c.req.json().catch(() => null);
  return body && typeof body === "object" ? (body as Partial<T>) : {};
}

/* Hash both sides first so the comparison is constant-time and length-independent. */
async function sameSecret(given: string, secret: string) {
  if (!given || !secret) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(secret)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++)
    diff |= (x[i] as number) ^ (y[i] as number);
  return diff === 0;
}
