import type { KvCounterStoreOptions } from "./types.js";
import type { CounterStore } from "../../ratelimit/limiter.js";
import type { KVLike } from "../../store/kv.js";
import { expiryOptions } from "../ttl.js";

/** Not atomic: concurrent increments can read the same count. Limits on KV are approximate. */
export class KvCounterStore implements CounterStore {
  private readonly prefix: string;

  constructor(
    private readonly kv: KVLike,
    options: KvCounterStoreOptions = {},
  ) {
    this.prefix = options.prefix ?? "pattern:";
  }

  async increment(key: string, expiresAt: number): Promise<number> {
    const name = `${this.prefix}ctr:${key}`;
    const current = await this.kv.get(name, "json");
    const next = (typeof current === "number" ? current : 0) + 1;
    await this.kv.put(name, JSON.stringify(next), expiryOptions(expiresAt));
    return next;
  }
}
