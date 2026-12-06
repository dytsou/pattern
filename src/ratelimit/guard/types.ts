import type { Env, Context } from "hono";
import { type CounterStore } from "../limiter.js";
import type { GuardAction } from "../../hono/index.js";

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
