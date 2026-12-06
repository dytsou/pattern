import type { TokenRecord } from "../types.js";

/** KV refuses expirations closer than 60 seconds. */
export const MIN_TTL = 60;

export function isRecord(value: unknown): value is TokenRecord {
  if (!value || typeof value !== "object") return false;
  const r = value as Partial<TokenRecord>;
  return (
    typeof r.jti === "string" &&
    (r.kind === "access" || r.kind === "delegation") &&
    typeof r.expiresAt === "number"
  );
}
