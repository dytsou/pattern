import type { Row } from "./types.js";
import type { TokenRequest } from "../../store/requests.js";

export const COLUMNS =
  "id, poll_hash, name, days, grants, status, created_at, expires_at, approved_grants, approved_days, approved_token, client_ip, user_agent";

export function toValues(r: TokenRequest): unknown[] {
  return [
    r.id,
    r.pollHash,
    r.name,
    r.days,
    JSON.stringify(r.grants),
    r.status,
    r.createdAt,
    r.expiresAt,
    r.approvedGrants ? JSON.stringify(r.approvedGrants) : null,
    r.approvedDays ?? null,
    r.approvedToken ?? null,
    r.clientIp ?? null,
    r.userAgent ?? null,
  ];
}

export function fromRow(row: Row): TokenRequest {
  return {
    id: row.id,
    pollHash: row.poll_hash,
    name: row.name,
    days: row.days,
    grants: JSON.parse(row.grants),
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    ...(row.approved_grants
      ? { approvedGrants: JSON.parse(row.approved_grants) }
      : {}),
    ...(row.approved_days !== null ? { approvedDays: row.approved_days } : {}),
    ...(row.approved_token ? { approvedToken: row.approved_token } : {}),
    ...(row.client_ip ? { clientIp: row.client_ip } : {}),
    ...(row.user_agent ? { userAgent: row.user_agent } : {}),
  };
}

export const PLACEHOLDERS: string = Array.from({ length: 13 }, () => "?").join(
  ", ",
);
