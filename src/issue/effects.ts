/** Functions with side effects: store access, randomness, keys, the clock, or logging. Pure code lives in helpers.ts. */
import {
  type TokenStore,
  isEpochTokenStore,
  epochAllows,
} from "../store/index.js";
import type { TokenClaims } from "../types.js";

export async function parentRevoked(
  store: TokenStore,
  parent: TokenClaims,
): Promise<boolean> {
  if (isEpochTokenStore(store)) {
    return !epochAllows(parent.epoch, store.currentEpoch());
  }
  return await store.isRevoked(parent.jti);
}
