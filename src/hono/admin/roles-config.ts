import type { Roles } from "../../types.js";
import type { RoleOptions } from "./roles-config/types.js";
import { rolesFor, resolveRoleSettings } from "./roles-config/helpers.js";
export type { RoleOptions } from "./roles-config/types.js";
export type { RoleSettings } from "./roles-config/types.js";
export { resolveRoleSettings } from "./roles-config/helpers.js";
export { rolesFor } from "./roles-config/helpers.js";

/**
 * Roles for verifying owner and member tokens outside patternAdmin, such as an app's own API
 * on the same secret and store. Owner and member tokens carry only a role name, so a verifier
 * without these roles rejects them. Pass the same `owner` and `member` options as patternAdmin,
 * or the grants will not match.
 */
export function adminRoles(options: RoleOptions): Roles {
  return rolesFor(resolveRoleSettings(options));
}
