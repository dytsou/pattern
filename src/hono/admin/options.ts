import type { Context, Env } from "hono";
import type { TokenRecord, TokenStore } from "../../store/types.js";
import type { Grant, TokenClaims } from "../../types.js";
import {
  type AdminLocale,
  type AdminMessages,
  adminMessages,
} from "./messages.js";
import { normalizeBase } from "./http.js";

/** A store the management page can list. `KvTokenStore` and `MemoryTokenStore` qualify. */
export type ListableTokenStore = TokenStore & {
  list(): TokenRecord[] | Promise<TokenRecord[]>;
};

export interface PatternAdminOptions<E extends Env = Env> {
  /** Where the admin area lives, e.g. `/admin`. A trailing slash is ignored. */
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

/** Options with every default filled in; what the routes read. */
export interface AdminConfig<E extends Env = Env> {
  base: string;
  m: AdminMessages;
  cookie: string;
  heading: string;
  owner: { grants: Grant[]; days: number };
  member: { grants: Grant[]; days: number };
  secret: PatternAdminOptions<E>["secret"];
  store: PatternAdminOptions<E>["store"];
  fallback?: PatternAdminOptions<E>["fallback"];
}

export function resolveConfig<E extends Env>(
  options: PatternAdminOptions<E>,
): AdminConfig<E> {
  const base = normalizeBase(options.basePath);
  const m = adminMessages[options.locale ?? "en"];
  return {
    base,
    m,
    cookie: options.cookieName ?? "pattern_admin",
    heading: options.title ?? m.loginHeading,
    owner: {
      grants: options.owner?.grants ?? [
        { method: "GET", path: `${base}/**` },
        { method: "POST", path: `${base}/**` },
      ],
      days: options.owner?.days ?? 365,
    },
    member: {
      grants: options.member?.grants ?? [{ method: "GET", path: base }],
      days: options.member?.days ?? 30,
    },
    secret: options.secret,
    store: options.store,
    fallback: options.fallback,
  };
}
