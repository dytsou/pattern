import type { KVLike } from "../../store/index.js";

/** Fake KV: expiring entries and small list pages, so pagination is exercised. */
export class FakeKv implements KVLike {
  readonly entries: Map<string, { value: string; expiresAt?: number }> =
    new Map();
  now: () => number = () => Math.floor(Date.now() / 1000);

  get(key: string, _type: "json"): Promise<unknown> {
    const entry = this.live(key);
    return Promise.resolve(entry ? JSON.parse(entry.value) : null);
  }

  put(
    key: string,
    value: string,
    options?: { expiration?: number; expirationTtl?: number },
  ): Promise<void> {
    const expiresAt =
      options?.expiration ??
      (options?.expirationTtl ? this.now() + options.expirationTtl : undefined);
    this.entries.set(key, { value, expiresAt });
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.entries.delete(key);
    return Promise.resolve();
  }

  list({
    prefix,
    cursor,
  }: {
    prefix: string;
    cursor?: string;
  }): Promise<
    | { keys: { name: string }[]; list_complete: false; cursor: string }
    | { keys: { name: string }[]; list_complete: true }
  > {
    const names = [...this.entries.keys()]
      .filter((k) => k.startsWith(prefix) && this.live(k))
      .sort();
    const start = cursor ? Number(cursor) : 0;
    const keys = names.slice(start, start + 2).map((name) => ({ name }));
    const next = start + 2;
    return Promise.resolve(
      next < names.length
        ? { keys, list_complete: false as const, cursor: String(next) }
        : { keys, list_complete: true as const },
    );
  }

  private live(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== undefined && entry.expiresAt <= this.now())
      return undefined;
    return entry;
  }
}
