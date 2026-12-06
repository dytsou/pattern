import type { TokenRequest } from "./types.js";

export function isRequest(value: unknown): value is TokenRequest {
  if (!value || typeof value !== "object") return false;
  const r = value as Partial<TokenRequest>;
  return (
    typeof r.id === "string" &&
    typeof r.pollHash === "string" &&
    typeof r.name === "string" &&
    typeof r.days === "number" &&
    Array.isArray(r.grants) &&
    typeof r.createdAt === "number" &&
    typeof r.expiresAt === "number" &&
    (r.status === "pending" || r.status === "approved" || r.status === "denied")
  );
}
