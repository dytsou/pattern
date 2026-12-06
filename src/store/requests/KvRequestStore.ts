import type {
  RequestStore,
  KvRequestStoreOptions,
  TokenRequest,
} from "./types.js";
import { isRequest } from "./helpers.js";
import type { KVLike } from "../kv.js";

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
