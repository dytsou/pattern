import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { trimTrailingSlashes } from "../../path.js";
import { bearer } from "../middleware.js";

/* Copy first: responses from fetch() (e.g. ASSETS) have immutable headers. */
export function noStore(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "private, no-store");
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

/** The caller's token: an `Authorization: Bearer` header wins over the login cookie. */
export function readToken(c: Context, cookie: string): string {
  return bearer(c.req.header("Authorization")) ?? getCookie(c, cookie) ?? "";
}

export function normalizeBase(path: string): string {
  const base = trimTrailingSlashes(path);
  if (base === "" || !/^\/[A-Za-z0-9._~\-/]*$/.test(base)) {
    throw new Error(`patternAdmin: invalid basePath "${path}"`);
  }
  return base;
}

/** A lifetime in days, clamped to one hour .. ten years. */
export function clampDays(value: unknown, fallback: number): number {
  const days =
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(Math.max(days, 1 / 24), 3650);
}

export async function readJson<T>(c: Context): Promise<Partial<T>> {
  const body = await c.req.json().catch(() => null);
  return body && typeof body === "object" ? (body as Partial<T>) : {};
}

export async function readForm(c: Context): Promise<Record<string, string>> {
  const form = await c.req.formData().catch(() => null);
  const fields: Record<string, string> = {};
  form?.forEach((value, key) => {
    if (typeof value === "string") fields[key] = value;
  });
  return fields;
}

/* Hash both sides first so the comparison is constant-time and length-independent.
   A plain XOR loop keeps it portable to Node, Bun and Deno, not only Workers. */
export async function sameSecret(
  given: string,
  secret: string,
): Promise<boolean> {
  if (!given || !secret) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(secret)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) {
    diff |= (x[i] as number) ^ (y[i] as number);
  }
  return diff === 0;
}
