/** Functions with side effects: store access, randomness, keys, the clock, or logging. Pure code lives in helpers.ts. */
import { hex } from "./helpers.js";
import type { RequestStore, TokenRequest } from "../../../store/requests.js";

export function newPollSecret(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

/** Writes a decision. Only a pending request can be decided, so the compare-and-set is from pending. */
export async function decideOnce(
  requests: RequestStore,
  next: TokenRequest,
): Promise<boolean> {
  if (requests.compareAndSetStatus) {
    return requests.compareAndSetStatus(next.id, "pending", next);
  }
  await requests.put(next);
  return true;
}

export async function takeByDelete(
  requests: RequestStore,
  id: string,
  r: TokenRequest,
): Promise<TokenRequest> {
  await requests.delete(id);
  return r;
}
