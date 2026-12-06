/** How long a request waits for a decision. */
export const REQUEST_TTL: number = 30 * 60;

/** How long an approved request waits to be claimed. */
export const APPROVAL_TTL: number = 10 * 60;

/**
 * Pending requests kept at once. Requests are anonymous, so the oldest pending one is evicted
 * to make room. The count is approximate under concurrency.
 */
export const MAX_PENDING = 50;

export const MAX_PENDING_PER_CLIENT = 5;

export const MAX_USER_AGENT = 200;

export const MAX_NAME = 100;

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return hex(new Uint8Array(digest));
}

export function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
