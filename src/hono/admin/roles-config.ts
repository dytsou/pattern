import type { Grant, Roles } from "../../types.js";
import { normalizeBase } from "./http.js";
import type { PatternAdminOptions } from "./options.js";

export interface RoleSettings {
  owner: { grants: Grant[]; days: number };
  member: { grants: Grant[]; days: number };
}

/** The owner and member grants and lifetimes, with defaults filled in for `basePath`. */
export function resolveRoleSettings(
  options: Pick<PatternAdminOptions, "basePath" | "owner" | "member">,
): RoleSettings {
  const base = normalizeBase(options.basePath);
  return {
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
  };
}

/** The roles that owner and member tokens are signed with. */
export function rolesFor(settings: RoleSettings): Roles {
  return {
    owner: {
      grants: settings.owner.grants,
      delegatable: settings.member.grants,
    },
    member: { grants: settings.member.grants },
  };
}

/**
 * Roles for verifying owner and member tokens outside patternAdmin, such as an app's own API
 * on the same secret and store. Owner and member tokens carry only a role name, so a verifier
 * without these roles rejects them. Pass the same `owner` and `member` options as patternAdmin,
 * or the grants will not match.
 */
export function adminRoles(
  options: Pick<PatternAdminOptions, "basePath" | "owner" | "member">,
): Roles {
  return rolesFor(resolveRoleSettings(options));
}
