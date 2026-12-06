/** Minimal Workers KV surface used by the adapter (structurally matches `KVNamespace`). */
export interface KVLike {
  get(key: string, type: "json"): Promise<unknown>;
  put(
    key: string,
    value: string,
    options?: { expiration?: number; expirationTtl?: number },
  ): Promise<void>;
  list(options: {
    prefix: string;
    cursor?: string;
  }): Promise<
    | { keys: { name: string }[]; list_complete: false; cursor: string }
    | { keys: { name: string }[]; list_complete: true }
  >;
  /** Needed only by token requests, to drop a claimed or evicted entry. */
  delete?(key: string): Promise<void>;
}

export interface KvTokenStoreOptions {
  /** Key prefix, so several apps can share one namespace. Default `pattern:`. */
  prefix?: string;
  /**
   * Treat a jti with no record as revoked. The namespace then becomes an allowlist:
   * only tokens minted through this store pass, and every token can be listed and
   * revoked one by one. Default `false` (unknown jti passes, like the other stores).
   */
  requireRecord?: boolean;
}
