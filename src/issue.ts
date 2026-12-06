import { buildDiff, intersectGrants } from "./intersect.js";
import { lookupRole, resolveRole } from "./roles.js";
import { isEpochTokenStore, type TokenStore } from "./store/index.js";
import { audienceMatches, newJti, signToken, verifyToken } from "./token.js";
import type { IssueRequest, IssueResult, Roles, TokenClaims } from "./types.js";
import { overScope, attenuateDelegatable } from "./issue/helpers.js";
import { parentRevoked } from "./issue/effects.js";

export async function issueChild(
  req: IssueRequest,
  secret: string | readonly string[],
  store: TokenStore,
  now: number = Date.now(),
  roles?: Roles,
  audience?: string,
): Promise<IssueResult> {
  const signingKey = (typeof secret === "string" ? [secret] : secret)[0];
  if (signingKey === undefined) throw new Error("issueChild needs a secret");
  if (
    req.role !== undefined &&
    (req.grants !== undefined || req.delegatable !== undefined)
  ) {
    throw new Error(
      "A role child takes its grants and delegatable from the role; do not pass grants or delegatable with role",
    );
  }
  if (!Number.isFinite(req.expiresAt)) {
    return { ok: false, reason: "invalid_expiry" };
  }
  if (
    req.maxDepth !== undefined &&
    (!Number.isInteger(req.maxDepth) || req.maxDepth < 0)
  ) {
    return { ok: false, reason: "invalid_max_depth" };
  }

  const verified = await verifyToken(req.parent, secret, now);
  if (!verified.ok) {
    return { ok: false, reason: verified.reason };
  }
  if (!audienceMatches(verified.claims, audience)) {
    return { ok: false, reason: "invalid_token" };
  }
  const parent = resolveRole(verified.claims, roles);
  if (!parent) return { ok: false, reason: "invalid_token" };
  if (parent.kind !== "delegation") {
    return { ok: false, reason: "not_delegatable" };
  }
  if (parent.cnf && req.cnf && req.cnf.jkt !== parent.cnf.jkt) {
    return { ok: false, reason: "invalid_cnf" };
  }
  const cnf = parent.cnf ?? req.cnf;
  if (await parentRevoked(store, parent)) {
    return { ok: false, reason: "revoked" };
  }

  // Role names are looked up only after the caller is known to be allowed to issue,
  // so a caller without issuing rights learns nothing about which roles exist.
  const role = req.role === undefined ? undefined : lookupRole(roles, req.role);
  if (req.role !== undefined && !role) {
    return { ok: false, reason: "role_denied" };
  }

  const requested = role ? role.grants : req.grants;
  if (!requested) return { ok: false, reason: "missing_grants" };

  const parentCaps = parent.delegatable ?? parent.grants;
  const grantResult = intersectGrants(parentCaps, requested);
  if (!grantResult.ok) return overScope(role, grantResult.excess);

  const deleg = attenuateDelegatable(
    parentCaps,
    role ? role.delegatable : req.delegatable,
  );
  if (!deleg.ok) return overScope(role, deleg.excess);
  const childDelegatable = deleg.grants;

  // Every failure of a role child reads as role_denied, so a caller cannot tell which
  // roles exist from the reason it gets back.
  if (req.expiresAt > parent.exp) {
    if (role) return { ok: false, reason: "role_denied" };
    return {
      ok: false,
      reason: "expiry_exceeds_parent",
      diff: buildDiff({ expiryTooLong: true }),
    };
  }

  const nextDepth = parent.depth + 1;
  const maxDepth = Math.min(parent.maxDepth, req.maxDepth ?? parent.maxDepth);
  const kind = req.kind ?? "access";
  if (
    nextDepth > maxDepth ||
    (kind === "delegation" && nextDepth >= maxDepth)
  ) {
    if (role) return { ok: false, reason: "role_denied" };
    return {
      ok: false,
      reason: "depth_exceeded",
      diff: buildDiff({ depthExceeded: true }),
    };
  }

  const base = {
    jti: newJti(),
    kind,
    exp: req.expiresAt,
    depth: nextDepth,
    maxDepth,
    parentJti: parent.jti,
    name: req.name,
    ...(parent.aud !== undefined ? { aud: parent.aud } : {}),
    ...(cnf ? { cnf } : {}),
  };
  const claims: TokenClaims =
    req.role === undefined
      ? {
          ...base,
          grants: grantResult.grants,
          delegatable:
            kind === "delegation"
              ? (childDelegatable ?? grantResult.grants)
              : undefined,
        }
      : // A role token signs only the role name; verify fills in the grants.
        { ...base, role: req.role, grants: [], delegatable: undefined };
  if (isEpochTokenStore(store)) {
    claims.epoch = store.currentEpoch();
  }

  const token = await signToken(claims, signingKey);
  await store.put({
    jti: claims.jti,
    parentJti: parent.jti,
    kind: claims.kind,
    expiresAt: claims.exp,
    name: claims.name,
    grants: claims.grants,
    delegatable: claims.delegatable,
    role: claims.role,
  });

  // Return the claims as verify will see them, so issue and mint agree.
  return { ok: true, token, claims: resolveRole(claims, roles) ?? claims };
}
