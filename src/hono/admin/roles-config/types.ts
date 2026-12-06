import type { Grant } from "../../../types.js";

export interface RoleOptions {
  basePath: string;
  owner?: { grants?: Grant[]; days?: number };
  member?: { grants?: Grant[]; days?: number };
}

export interface RoleSettings {
  owner: { grants: Grant[]; days: number };
  member: { grants: Grant[]; days: number };
}
