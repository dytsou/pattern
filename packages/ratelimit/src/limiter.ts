export interface CounterStore {
  increment(key: string, expiresAt: number): Promise<number>;
}

export interface RateLimitHit {
  allowed: boolean;
  count: number;
  limit: number;
  retryAfter: number;
}

export interface RateLimiterOptions {
  store: CounterStore;
  limit: number;
  windowSeconds: number;
  prefix?: string;
  now?: () => number;
}

export interface RateLimiter {
  hit(key: string): Promise<RateLimitHit>;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { store, limit, windowSeconds } = options;
  const prefix = options.prefix ?? "";
  const now = options.now ?? (() => Date.now() / 1000);
  return {
    async hit(key) {
      const current = Math.floor(now());
      const window = Math.floor(current / windowSeconds);
      const expiresAt = (window + 1) * windowSeconds;
      const count = await store.increment(
        `${prefix}${key}:${window}`,
        expiresAt,
      );
      return {
        allowed: count <= limit,
        count,
        limit,
        retryAfter: Math.max(1, expiresAt - current),
      };
    },
  };
}

export class MemoryCounterStore implements CounterStore {
  private readonly rows = new Map<string, { n: number; expiresAt: number }>();

  constructor(private readonly now: () => number = () => Date.now() / 1000) {}

  increment(key: string, expiresAt: number): Promise<number> {
    const current = this.now();
    for (const [k, row] of this.rows) {
      if (row.expiresAt <= current) this.rows.delete(k);
    }
    const row = this.rows.get(key) ?? { n: 0, expiresAt };
    row.n += 1;
    this.rows.set(key, row);
    return Promise.resolve(row.n);
  }
}
