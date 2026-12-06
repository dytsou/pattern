import type { KVLike, KvTokenStoreOptions } from "./types.js";
import { MIN_TTL, isRecord } from "./helpers.js";
import type { TokenStore, TokenRecord } from "../types.js";

/**
 * Exact-jti token store on Workers KV.
 *
 * Keys: `<prefix>tok:<jti>` holds the record; `<prefix>child:<parent>:<jti>` indexes
 * children for cascade. Both expire with the token. KV is eventually consistent, so
 * a revoke can take up to about a minute to reach every location.
 */
export class KvTokenStore implements TokenStore {
  private readonly prefix: string;
  private readonly requireRecord: boolean;

  constructor(
    private readonly kv: KVLike,
    options: KvTokenStoreOptions = {},
  ) {
    this.prefix = options.prefix ?? "pattern:";
    this.requireRecord = options.requireRecord ?? false;
  }

  private tokenKey(jti: string) {
    return `${this.prefix}tok:${jti}`;
  }

  private childPrefix(parent: string) {
    return `${this.prefix}child:${parent}:`;
  }

  private expiry(expiresAt: number, now = Date.now()) {
    const floor = Math.floor(now / 1000) + MIN_TTL;
    return expiresAt >= floor
      ? { expiration: expiresAt }
      : { expirationTtl: MIN_TTL };
  }

  async put(record: TokenRecord): Promise<void> {
    const expiry = this.expiry(record.expiresAt);
    await this.kv.put(
      this.tokenKey(record.jti),
      JSON.stringify(record),
      expiry,
    );
    if (record.parentJti) {
      await this.kv.put(
        this.childPrefix(record.parentJti) + record.jti,
        "",
        expiry,
      );
    }
  }

  async get(jti: string): Promise<TokenRecord | null> {
    const value = await this.kv.get(this.tokenKey(jti), "json");
    return isRecord(value) ? value : null;
  }

  async isRevoked(jti: string): Promise<boolean> {
    const record = await this.get(jti);
    if (!record) return this.requireRecord;
    return Boolean(record.revokedAt);
  }

  async revoke(
    jti: string,
    cascade: boolean,
    now: number = Date.now(),
  ): Promise<void> {
    const ts = Math.floor(now / 1000);
    const queue = [jti];
    while (queue.length) {
      const current = queue.shift() as string;
      await this.mark(current, ts);
      if (!cascade) return;
      queue.push(...(await this.children(current)));
    }
  }

  /** Every record under the prefix, revoked ones included. Expired ones are gone. */
  async list(): Promise<TokenRecord[]> {
    const names = await this.keys(`${this.prefix}tok:`);
    const records = await Promise.all(
      names.map((name) => this.get(name.slice(`${this.prefix}tok:`.length))),
    );
    return records.filter((r): r is TokenRecord => r !== null);
  }

  private async mark(jti: string, ts: number) {
    const record = await this.get(jti);
    if (record?.revokedAt) return;
    // An unknown jti still gets a tombstone, so revoking a token minted
    // elsewhere with the same secret takes effect. It has no known expiry.
    const next: TokenRecord = record
      ? { ...record, revokedAt: ts }
      : { jti, kind: "access", expiresAt: 0, revokedAt: ts };
    await this.kv.put(
      this.tokenKey(jti),
      JSON.stringify(next),
      record ? this.expiry(record.expiresAt) : undefined,
    );
  }

  private async children(parent: string) {
    const prefix = this.childPrefix(parent);
    return (await this.keys(prefix)).map((name) => name.slice(prefix.length));
  }

  private async keys(prefix: string) {
    const names: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await this.kv.list({ prefix, cursor });
      names.push(...page.keys.map((k) => k.name));
      if (page.list_complete) return names;
      cursor = page.cursor;
    }
  }
}
