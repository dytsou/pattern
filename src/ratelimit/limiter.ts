import type { RateLimiterOptions, RateLimiter } from "./limiter/types.js";
export type { CounterStore } from "./limiter/types.js";
export type { RateLimitHit } from "./limiter/types.js";
export type { RateLimiterOptions } from "./limiter/types.js";
export type { RateLimiter } from "./limiter/types.js";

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
export { MemoryCounterStore } from "./limiter/MemoryCounterStore.js";
