import type { Grant } from "../types.js";

export interface TokenRecord {
  jti: string;
  parentJti?: string;
  kind: "access" | "delegation";
  expiresAt: number;
  revokedAt?: number;
  /** Operator label copied from the claims, for listing. */
  name?: string;
  /** Copied from the claims so stores can show what a token may do. */
  grants?: Grant[];
  delegatable?: Grant[];
  /** Role name for role tokens; their grants live in the `roles` option, not here. */
  role?: string;
}

export interface TokenStore {
  put(record: TokenRecord): Promise<void>;
  get(jti: string): Promise<TokenRecord | null>;
  /** Mark jti revoked; if cascade, also all descendants. */
  revoke(jti: string, cascade: boolean, now?: number): Promise<void>;
  isRevoked(jti: string): Promise<boolean>;
}

/** Optional operator visibility — MemoryTokenStore implements this. */
export interface TokenStoreStats {
  total: number;
  revoked: number;
  active: number;
}
