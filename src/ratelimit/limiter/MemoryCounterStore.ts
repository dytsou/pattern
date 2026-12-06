import type { CounterStore } from "./types.js";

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
