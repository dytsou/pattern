import type { Pattern } from "../../pattern.js";
import type { TokenClaims } from "../../types.js";
import type { ListableTokenStore } from "./options.js";

/** Per-request state: the pattern instance, and the caller once the gate has let them in. */
export interface Session {
  pattern: Pattern;
  store: ListableTokenStore;
  token: string;
  claims?: TokenClaims;
  keys: readonly string[];
}

export interface RequestOrigin {
  clientIp?: string;
  userAgent?: string;
}

export type Issued =
  | { ok: true; token: string; jti: string; expiresAt: number }
  | { ok: false; error: string };

export type Claimed =
  | { status: "pending"; expiresAt: number }
  | { status: "denied" }
  | { status: "approved"; token: string; jti: string; expiresAt: number };

export type RequestInput = {
  name?: unknown;
  days?: unknown;
  grants?: unknown;
};
