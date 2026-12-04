import type { Context, Env } from "hono";
import type { RequestStore } from "../../store/requests.js";
import type { TokenRecord, TokenStore } from "../../store/types.js";
import type { Grant, TokenClaims } from "../../types.js";
import {
  type AdminLocale,
  type AdminMessages,
  adminMessages,
} from "./messages.js";
import { normalizeBase } from "./http.js";
import { resolveRoleSettings } from "./roles-config.js";

/** A store the management page can list. `KvTokenStore` and `MemoryTokenStore` qualify. */
export type ListableTokenStore = TokenStore & {
  list(): TokenRecord[] | Promise<TokenRecord[]>;
};

export type GuardAction =
  | "login"
  | "bootstrap"
  | "token-request"
  | "token-poll";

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
  /** Owner tokens are minted by bootstrap. Default: GET and POST on `<base>/**`, 90 days. */
  owner?: { grants?: Grant[]; days?: number };
  /** Member tokens are issued from the management page. Default: GET `<base>` only, 30 days. */
  member?: { grants?: Grant[]; days?: number };
  /**
   * Turns on token requests. Anyone may ask for a token by posting to `<base>/token-requests`;
   * an owner approves it on the management page, and the requester polls to claim it. Without
   * this option the request routes do not exist and the page has no request section. Use a
   * store with expiry, such as `KvRequestStore`.
   */
  requests?: (c: Context<E>) => RequestStore;
  audience?: string;
  previousSecrets?: (c: Context<E>) => readonly string[];
  bootstrap?: "once" | "always";
  clientIp?: (c: Context<E>) => string | undefined;
  guard?: (
    c: Context<E>,
    action: GuardAction,
  ) => Response | undefined | Promise<Response | undefined>;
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
  requests?: PatternAdminOptions<E>["requests"];
  fallback?: PatternAdminOptions<E>["fallback"];
  audience?: string;
  previousSecrets?: PatternAdminOptions<E>["previousSecrets"];
  bootstrap: "once" | "always";
  clientIp: (c: Context<E>) => string | undefined;
  guard?: PatternAdminOptions<E>["guard"];
}

export function cloudflareClientIp<E extends Env>(
  c: Context<E>,
): string | undefined {
  return c.req.header("CF-Connecting-IP")?.trim() || undefined;
}

export function resolveConfig<E extends Env>(
  options: PatternAdminOptions<E>,
): AdminConfig<E> {
  const base = normalizeBase(options.basePath);
  const m = adminMessages[options.locale ?? "en"];
  const roles = resolveRoleSettings(options);
  return {
    base,
    m,
    cookie: options.cookieName ?? "pattern_admin",
    heading: options.title ?? m.loginHeading,
    owner: roles.owner,
    member: roles.member,
    secret: options.secret,
    store: options.store,
    requests: options.requests,
    fallback: options.fallback,
    audience: options.audience,
    previousSecrets: options.previousSecrets,
    bootstrap: options.bootstrap ?? "once",
    clientIp: options.clientIp ?? cloudflareClientIp,
    guard: options.guard,
  };
}
