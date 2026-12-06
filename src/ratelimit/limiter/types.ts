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
