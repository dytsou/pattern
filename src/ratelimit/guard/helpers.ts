import type { Env, Context } from "hono";

export function defaultKey<E extends Env>(c: Context<E>): string | undefined {
  return c.req.header("CF-Connecting-IP")?.trim() || undefined;
}
