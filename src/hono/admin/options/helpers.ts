import type { Env, Context } from "hono";

export function cloudflareClientIp<E extends Env>(
  c: Context<E>,
): string | undefined {
  return c.req.header("CF-Connecting-IP")?.trim() || undefined;
}
