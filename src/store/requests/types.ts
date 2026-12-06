import type { Grant } from "../../types.js";

export type TokenRequestStatus = "pending" | "approved" | "denied";

/**
 * A request for a token. It waits for an owner's decision and, once approved, for the
 * requester to poll and claim the token. It is dropped at `expiresAt` whatever its status.
 */
export interface TokenRequest {
  id: string;
  /** SHA-256 hex of the poll secret. The secret itself is returned once, to the requester. */
  pollHash: string;
  name: string;
  /** Days the requester asked for. */
  days: number;
  /** Grants the requester asked for. */
  grants: Grant[];
  status: TokenRequestStatus;
  /** Unix milliseconds. Orders requests, so the oldest pending one is the first evicted. */
  createdAt: number;
  /** Unix seconds. */
  expiresAt: number;
  /** Set on approval: exactly what the approved token carries. */
  approvedGrants?: Grant[];
  approvedDays?: number;
  /**
   * Set on approval: the token the approving owner issued as its child, held here until the
   * requester claims it, which happens once. It is sealed with AES-GCM under a key derived from
   * the signing secret, and revoking the owner cascades to it.
   */
  approvedToken?: string;
  clientIp?: string;
  userAgent?: string;
}

/** Where pending token requests live. Entries must expire, so use a store with TTLs (KV). */
export interface RequestStore {
  put(request: TokenRequest): Promise<void>;
  get(id: string): Promise<TokenRequest | null>;
  delete(id: string): Promise<void>;
  list(): Promise<TokenRequest[]>;
  /**
   * Writes `next` only while the stored status is still `from`, in one step. Returns false when
   * another writer got there first. Without it the service reads, then writes, so two owners
   * deciding the same request can both succeed.
   */
  compareAndSetStatus?(
    id: string,
    from: TokenRequestStatus,
    next: TokenRequest,
  ): Promise<boolean>;
  /**
   * Removes the record and returns it in one step, so exactly one caller gets it. Without it the
   * service reads, then deletes, so two polls can both claim the token.
   */
  take?(id: string): Promise<TokenRequest | null>;
}

export interface KvRequestStoreOptions {
  /** Key prefix, so the requests can share a namespace with tokens. Default `pattern:`. */
  prefix?: string;
}
