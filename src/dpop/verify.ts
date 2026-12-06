import type { Pattern } from "../pattern.js";
import type { TokenClaims } from "../types.js";
import { jwkThumbprint } from "./jwk.js";
import type { ReplayStore } from "./replay.js";
import { verifyProof } from "./proof.js";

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

const DPOP_SCHEME = /^DPoP\s+(\S+)$/i;

export async function verifyDpopRequest(
  request: Request,
  options: DpopOptions,
): Promise<DpopResult> {
  const now = options.now ?? Date.now;
  const nowSeconds = Math.floor(now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? 60;
  const clockSkewSeconds = options.clockSkewSeconds ?? 5;

  const match = DPOP_SCHEME.exec(request.headers.get("Authorization") ?? "");
  const token = match?.[1];
  if (!token) return { ok: false, reason: "missing_token" };

  const verified = await options.pattern.verify(token, now());
  if (!verified.ok) {
    const reason =
      verified.reason === "expired" || verified.reason === "revoked"
        ? verified.reason
        : "invalid_token";
    return { ok: false, reason };
  }
  const claims = verified.claims;
  if (!claims.cnf?.jkt) return { ok: false, reason: "not_bound" };

  const proof = request.headers.get("DPoP");
  if (!proof) return { ok: false, reason: "missing_proof" };

  const checked = await verifyProof(proof, {
    method: request.method.toUpperCase(),
    url: request.url,
    accessToken: token,
    nowSeconds,
    maxAgeSeconds,
    clockSkewSeconds,
  });
  if (!checked.ok) return { ok: false, reason: checked.reason };

  const jkt = await jwkThumbprint(checked.jwk);
  if (jkt !== claims.cnf.jkt) return { ok: false, reason: "binding_mismatch" };

  const fresh = await options.replay.markOnce(
    checked.jti,
    nowSeconds + maxAgeSeconds + clockSkewSeconds,
  );
  if (!fresh) return { ok: false, reason: "proof_replayed" };

  return { ok: true, claims, jkt };
}
