/** Functions with side effects: store access, randomness, keys, the clock, or logging. Pure code lives in helpers.ts. */
let warnedMemoryStore = false;

export function warnMemoryStoreOnce(): void {
  if (warnedMemoryStore) return;
  warnedMemoryStore = true;
  console.warn(
    "[@dytsou/pattern] createPattern has no store, so revocations live in memory and are lost when the process or isolate restarts. Pass a durable store (D1TokenStore or KvTokenStore) in production.",
  );
}
