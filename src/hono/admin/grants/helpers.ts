import type { Grant, HttpMethod } from "../../../types.js";

const MAX_GRANTS = 50;

const METHODS: readonly string[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

/** Grants from JSON, `[{ method, path }]`. Null when any entry is malformed. */
export function parseGrants(value: unknown): Grant[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (value.length > MAX_GRANTS) return null;
  const grants: Grant[] = [];
  for (const entry of value) {
    const { method, path } = (entry ?? {}) as {
      method?: unknown;
      path?: unknown;
    };
    if (typeof method !== "string" || typeof path !== "string") return null;
    const upper = method.toUpperCase();
    if (!METHODS.includes(upper) || !path.startsWith("/")) return null;
    grants.push({ method: upper as HttpMethod, path });
  }
  return grants;
}

/** Grants from the admin form: one `METHOD /path` per line. Null when a line is malformed. */
export function parseGrantLines(text: string): Grant[] | null {
  const entries = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const parts = line.split(/\s+/);
      return parts.length === 2 ? { method: parts[0], path: parts[1] } : null;
    });
  return parseGrants(entries);
}
