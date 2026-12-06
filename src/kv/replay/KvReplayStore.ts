import type { KvReplayStoreOptions } from "./types.js";
import type { ReplayStore } from "../../dpop/replay.js";
import type { KVLike } from "../../store/kv.js";
import { expiryOptions } from "../ttl.js";

/** Not atomic: two first uses that race can both pass. Use D1ReplayStore where replay must be strict. */
export class KvReplayStore implements ReplayStore {
  private readonly prefix: string;

  constructor(
    private readonly kv: KVLike,
    options: KvReplayStoreOptions = {},
  ) {
    this.prefix = options.prefix ?? "pattern:";
  }

  async markOnce(jti: string, expiresAt: number): Promise<boolean> {
    const name = `${this.prefix}jti:${jti}`;
    if ((await this.kv.get(name, "json")) !== null) return false;
    await this.kv.put(name, "1", expiryOptions(expiresAt));
    return true;
  }
}
