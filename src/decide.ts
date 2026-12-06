import { matchPath } from "./path.js";
import type { Decision, HttpMethod, TokenClaims } from "./types.js";
import { ENCODED_SEPARATOR, grantsAllow } from "./decide/helpers.js";
export { grantsAllow } from "./decide/helpers.js";
export { denyStatus } from "./decide/helpers.js";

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
