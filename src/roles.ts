import type { RoleDefinition, Roles, TokenClaims } from "./types.js";

/**
 * Looks a role up by own property only, so `__proto__` or `toString` never resolve.
 * A definition whose shape is wrong (for example a missing `grants`, which a
 * caller can reach by bypassing the types) counts as unknown, so it fails closed.
 */
export function lookupRole(
  roles: Roles | undefined,
  role: unknown,
): RoleDefinition | undefined {
  if (!roles || typeof role !== "string" || !Object.hasOwn(roles, role)) {
    return undefined;
  }
  const def = roles[role];
  if (!def || !Array.isArray(def.grants)) return undefined;
  if (def.delegatable !== undefined && !Array.isArray(def.delegatable)) {
    return undefined;
  }
  return def;
}

/**
 * Claims with the role's current grants in place of the signed ones.
 * Claims without a role pass through unchanged; an unknown role gives `null`.
 * Internal only: it does not check the signature, so it must follow `verifyToken`.
 */
export function resolveRole(
  claims: TokenClaims,
  roles: Roles | undefined,
): TokenClaims | null {
  if (claims.role === undefined) return claims;
  const def = lookupRole(roles, claims.role);
  if (!def) return null;
  return {
    ...claims,
    grants: def.grants,
    delegatable:
      claims.kind === "delegation"
        ? (def.delegatable ?? def.grants)
        : undefined,
  };
}
