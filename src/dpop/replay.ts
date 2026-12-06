export interface ReplayStore {
  markOnce(jti: string, expiresAt: number): Promise<boolean>;
}

export class MemoryReplayStore implements ReplayStore {
  private readonly seen = new Map<string, number>();

  constructor(private readonly now: () => number = () => Date.now() / 1000) {}

  markOnce(jti: string, expiresAt: number): Promise<boolean> {
    const current = this.now();
    for (const [key, until] of this.seen) {
      if (until <= current) this.seen.delete(key);
    }
    if (this.seen.has(jti)) return Promise.resolve(false);
    this.seen.set(jti, expiresAt);
    return Promise.resolve(true);
  }
}
