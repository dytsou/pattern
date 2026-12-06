import type { Grant } from "./types.js";
import { grantCoveredBy } from "./intersect/helpers.js";
export { grantCoveredBy } from "./intersect/helpers.js";

export function intersectGrants(
  parentCaps: Grant[],
  requested: Grant[],
): { ok: true; grants: Grant[] } | { ok: false; excess: Grant[] } {
  const excess = requested.filter((r) => !grantCoveredBy(r, parentCaps));
  if (excess.length) return { ok: false, excess };
  return { ok: true, grants: requested };
}
export { buildDiff } from "./intersect/helpers.js";
