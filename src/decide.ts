import { matchPath } from "./path.js";
import type {
  Decision,
  DenyReason,
  Grant,
  HttpMethod,
  TokenClaims,
} from "./types.js";

const ENCODED_SEPARATOR = /%(?:2f|5c)/i;

export function grantsAllow(
  grants: Grant[],
  method: HttpMethod,
  path: string,
): boolean {
  if (ENCODED_SEPARATOR.test(path)) return false;
  return grants.some((g) => g.method === method && matchPath(g.path, path));
}

export function denyStatus(reason: DenyReason): 401 | 403 {
  return reason === "method_not_allowed" ||
    reason === "path_not_allowed" ||
    reason === "not_delegatable"
    ? 403
    : 401;
}

/** Joint allowlist decision from verified claims. */
export function decideFromClaims(
  claims: TokenClaims,
  method: HttpMethod,
  path: string,
): Decision {
  if (ENCODED_SEPARATOR.test(path)) {
    return { allow: false, reason: "path_not_allowed" };
  }
  if (!grantsAllow(claims.grants, method, path)) {
    const methodOk = claims.grants.some((g) => matchPath(g.path, path));
    return {
      allow: false,
      reason: methodOk ? "method_not_allowed" : "path_not_allowed",
    };
  }
  return { allow: true, claims };
}
