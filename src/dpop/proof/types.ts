import { type EcPublicJwk } from "../jwk.js";

export type ProofDenyReason =
  | "invalid_proof"
  | "proof_mismatch"
  | "proof_stale"
  | "ath_mismatch";

export type ProofResult =
  | { ok: true; jwk: EcPublicJwk; jti: string }
  | { ok: false; reason: ProofDenyReason };

export interface ProofInput {
  method: string;
  url: string;
  accessToken: string;
  nowSeconds: number;
  maxAgeSeconds: number;
  clockSkewSeconds: number;
}
