import type { CounterStore } from "./limiter.js";

export interface D1Like {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<unknown>;
    };
  };
}

export class D1CounterStore implements CounterStore {
  constructor(private readonly db: D1Like) {}

  async increment(key: string, expiresAt: number): Promise<number> {
    const row = await this.db
      .prepare(
        `INSERT INTO pattern_counters (k, n, expires_at) VALUES (?, 1, ?)
         ON CONFLICT(k) DO UPDATE SET n = n + 1
         RETURNING n`,
      )
      .bind(key, expiresAt)
      .first<{ n: number }>();
    if (!row) throw new Error("D1CounterStore: increment returned no row");
    return row.n;
  }

  async purgeExpired(now: number): Promise<void> {
    await this.db
      .prepare("DELETE FROM pattern_counters WHERE expires_at <= ?")
      .bind(now)
      .run();
  }
}
