import type { TokenClaims } from "../../types.js";
import type { Pattern } from "../../pattern.js";
import type { ReplayStore } from "../replay.js";

export type DpopDenyReason =
  | "missing_token"
  | "invalid_token"
  | "expired"
  | "revoked"
  | "not_bound"
  | "missing_proof"
  | "invalid_proof"
  | "proof_mismatch"
  | "proof_stale"
  | "ath_mismatch"
  | "binding_mismatch"
  | "proof_replayed";

export type DpopResult =
  | { ok: true; claims: TokenClaims; jkt: string }
  | { ok: false; reason: DpopDenyReason };

export interface DpopOptions {
  pattern: Pick<Pattern, "verify">;
  replay: ReplayStore;
  /** Milliseconds, like Date.now(). */
  now?: () => number;
  maxAgeSeconds?: number;
  clockSkewSeconds?: number;
}
