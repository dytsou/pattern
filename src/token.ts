import type { TokenClaims } from "./types.js";
import { b64url, timingSafeEqual, b64urlDecode } from "./token/helpers.js";
import { signPayload } from "./token/effects.js";
import type { VerifyFail } from "./token/types.js";
export { MIN_SECRET_BYTES } from "./token/helpers.js";
export { assertSecret } from "./token/helpers.js";
export { newJti } from "./token/effects.js";

export async function signToken(
  claims: TokenClaims,
  secret: string,
): Promise<string> {
  const payload = b64url(JSON.stringify(claims));
  const sig = await signPayload(payload, secret);
  return `pat.${payload}.${sig}`;
}
export { audienceMatches } from "./token/helpers.js";
export type { VerifyFail } from "./token/types.js";

export async function verifyToken(
  token: string,
  secret: string | readonly string[],
  now: number = Date.now(),
): Promise<VerifyFail> {
  const keys = typeof secret === "string" ? [secret] : secret;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "pat") {
    return { ok: false, reason: "invalid_token" };
  }
  const [, payload, sig] = parts;
  const a = new TextEncoder().encode(sig);
  let signed = false;
  for (const key of keys) {
    const expected = await signPayload(payload, key);
    signed = timingSafeEqual(a, new TextEncoder().encode(expected)) || signed;
  }
  if (!signed) {
    return { ok: false, reason: "invalid_token" };
  }
  let claims: TokenClaims;
  try {
    claims = JSON.parse(
      new TextDecoder().decode(b64urlDecode(payload)),
    ) as TokenClaims;
  } catch {
    return { ok: false, reason: "invalid_token" };
  }
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= now) {
    return { ok: false, reason: "expired" };
  }
  if (!claims.jti || !Array.isArray(claims.grants)) {
    return { ok: false, reason: "invalid_token" };
  }
  return { ok: true, claims };
}
