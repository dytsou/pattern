export {
  createPattern,
  type CreatePatternOptions,
  type Pattern,
  type StaticRoot,
} from "./pattern.js";
export { decideFromClaims, grantsAllow } from "./decide.js";
export { matchPath, normalizePath, trimTrailingSlashes } from "./path.js";
export { intersectGrants, grantCoveredBy, buildDiff } from "./intersect.js";
export { signToken, verifyToken, newJti } from "./token.js";
export { issueChild } from "./issue.js";
export {
  MemoryTokenStore,
  D1TokenStore,
  EpochTokenStore,
  isEpochTokenStore,
  epochAllows,
  type TokenStore,
  type TokenRecord,
  type TokenStoreStats,
  type D1Like,
  KvTokenStore,
  type KVLike,
  type KvTokenStoreOptions,
  KvRequestStore,
  type KvRequestStoreOptions,
  type RequestStore,
  type TokenRequest,
  type TokenRequestStatus,
} from "./store/index.js";
export type * from "./types.js";
export {
  MemoryReplayStore,
  jwkThumbprint,
  verifyDpopRequest,
  verifyProof,
  type DpopDenyReason,
  type DpopOptions,
  type DpopResult,
  type EcPublicJwk,
  type ProofDenyReason,
  type ProofResult,
  type ReplayStore,
} from "./dpop/index.js";
export {
  createRateLimiter,
  MemoryCounterStore,
  rateLimitGuard,
  type CounterStore,
  type LimitRule,
  type RateLimitGuardOptions,
  type RateLimitHit,
  type RateLimiter,
  type RateLimiterOptions,
} from "./ratelimit/index.js";
export { KvCounterStore, type KvCounterStoreOptions } from "./kv/index.js";
export { KvReplayStore, type KvReplayStoreOptions } from "./kv/index.js";
