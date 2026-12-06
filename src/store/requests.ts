import type { Grant } from "../types.js";
import type { KVLike } from "./kv.js";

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

/**
 * Token requests on Workers KV. Each request is one key, with KV expiration at `expiresAt`.
 * Needs `kv.delete`: a claimed or evicted request is removed, not left to expire.
 */
export class KvRequestStore implements RequestStore {
  private readonly prefix: string;
  private readonly remove: (key: string) => Promise<void>;

  constructor(
    private readonly kv: KVLike,
    options: KvRequestStoreOptions = {},
  ) {
    const del = kv.delete;
    if (typeof del !== "function") {
      throw new Error(
        "KvRequestStore needs a KV namespace with delete(key), such as Workers KVNamespace",
      );
    }
    this.remove = (key) => del.call(kv, key);
    this.prefix = options.prefix ?? "pattern:";
  }

  private key(id: string) {
    return `${this.prefix}req:${id}`;
  }

  async put(request: TokenRequest): Promise<void> {
    // KV refuses expirations closer than 60 seconds.
    const ttl = Math.max(60, request.expiresAt - Math.floor(Date.now() / 1000));
    await this.kv.put(this.key(request.id), JSON.stringify(request), {
      expirationTtl: ttl,
    });
  }

  async get(id: string): Promise<TokenRequest | null> {
    const value = await this.kv.get(this.key(id), "json");
    return isRequest(value) ? value : null;
  }

  async delete(id: string): Promise<void> {
    await this.remove(this.key(id));
  }

  async list(): Promise<TokenRequest[]> {
    const prefix = `${this.prefix}req:`;
    const names: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await this.kv.list({ prefix, cursor });
      names.push(...page.keys.map((k) => k.name));
      if (page.list_complete) break;
      cursor = page.cursor;
    }
    const found = await Promise.all(
      names.map((name) => this.get(name.slice(prefix.length))),
    );
    return found.filter((r): r is TokenRequest => r !== null);
  }
}

function isRequest(value: unknown): value is TokenRequest {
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
