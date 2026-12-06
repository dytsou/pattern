import type { Env } from "hono";
import { adminMessages } from "./messages.js";
import { normalizeBase } from "./http.js";
import { resolveRoleSettings } from "./roles-config.js";
import type { PatternAdminOptions, AdminConfig } from "./options/types.js";
import { cloudflareClientIp } from "./options/helpers.js";
export type { ListableTokenStore } from "./options/types.js";
export type { GuardAction } from "./options/types.js";
export type { PatternAdminOptions } from "./options/types.js";
export type { AdminConfig } from "./options/types.js";
export { cloudflareClientIp } from "./options/helpers.js";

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
