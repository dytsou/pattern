import type { IssueFail } from "./types.js";
import type { RoleDefinition, Grant } from "../types.js";
import { buildDiff, intersectGrants } from "../intersect.js";

/**
 * Over-scope is reported with its excess grants, except for a role child: a role's
 * contents are not echoed back, and an unknown role gets the same reason.
 */
export function overScope(
  role: RoleDefinition | undefined,
  excess: Grant[],
): IssueFail {
  if (role) return { ok: false, reason: "role_denied" };
  return {
    ok: false,
    reason: "privilege_escalation",
    diff: buildDiff({ excessGrants: excess }),
  };
}

export function attenuateDelegatable(
  parentCaps: Grant[],
  requested: Grant[] | undefined,
): { ok: true; grants: Grant[] | undefined } | { ok: false; excess: Grant[] } {
  if (!requested?.length) return { ok: true, grants: requested };
  const d = intersectGrants(parentCaps, requested);
  return d.ok
    ? { ok: true, grants: d.grants }
    : { ok: false, excess: d.excess };
}
