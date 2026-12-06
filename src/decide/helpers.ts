import type { Grant, HttpMethod, DenyReason } from "../types.js";
import { matchPath } from "../path.js";

export const ENCODED_SEPARATOR: RegExp = /%(?:2f|5c)/i;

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
