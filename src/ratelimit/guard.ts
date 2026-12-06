import type { Context, Env } from "hono";
import type { GuardAction } from "../hono/index.js";
import { createRateLimiter } from "./limiter.js";
import type { RateLimitGuardOptions } from "./guard/types.js";
import { defaultKey } from "./guard/helpers.js";
export type { LimitRule } from "./guard/types.js";
export type { RateLimitGuardOptions } from "./guard/types.js";

export function rateLimitGuard<E extends Env = Env>(
  options: RateLimitGuardOptions<E>,
): (c: Context<E>, action: GuardAction) => Promise<Response | undefined> {
  const keyOf = options.key ?? defaultKey;
  return async (c, action) => {
    const rule = options.limits[action];
    if (!rule) return undefined;
    const store =
      typeof options.store === "function" ? options.store(c) : options.store;
    const limiter = createRateLimiter({
      store,
      limit: rule.limit,
      windowSeconds: rule.windowSeconds,
      prefix: `${action}:`,
      now: options.now,
    });
    const hit = await limiter.hit(keyOf(c) ?? "unknown");
    if (hit.allowed) return undefined;
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(hit.retryAfter),
        "Cache-Control": "no-store",
      },
    });
  };
}
