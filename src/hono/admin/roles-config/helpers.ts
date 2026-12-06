import type { RoleOptions, RoleSettings } from "./types.js";
import { normalizeBase } from "../http.js";
import type { Roles } from "../../../types.js";

/** The owner and member grants and lifetimes, with defaults filled in for `basePath`. */
export function resolveRoleSettings(options: RoleOptions): RoleSettings {
  const base = normalizeBase(options.basePath);
  return {
    owner: {
      grants: options.owner?.grants ?? [
        { method: "GET", path: `${base}/**` },
        { method: "POST", path: `${base}/**` },
      ],
      days: options.owner?.days ?? 90,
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
