import type { Context, Env } from "hono";
import type { GuardAction } from "@dytsou/pattern/hono";
import { type CounterStore, createRateLimiter } from "./limiter.js";

export interface LimitRule {
  limit: number;
  windowSeconds: number;
}

export interface RateLimitGuardOptions<E extends Env = Env> {
  store: CounterStore | ((c: Context<E>) => CounterStore);
  limits: Partial<Record<GuardAction, LimitRule>>;
  key?: (c: Context<E>) => string | undefined;
  now?: () => number;
}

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

function defaultKey<E extends Env>(c: Context<E>): string | undefined {
  return c.req.header("CF-Connecting-IP")?.trim() || undefined;
}
