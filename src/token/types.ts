import type { TokenClaims } from "../types.js";

export type VerifyFail =
  | { ok: false; reason: "invalid_token" | "expired" }
  | { ok: true; claims: TokenClaims };
