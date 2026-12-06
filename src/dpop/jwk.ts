import type { EcPublicJwk } from "./jwk/types.js";
import { toBase64Url } from "./jwk/helpers.js";
export type { EcPublicJwk } from "./jwk/types.js";
export { toBase64Url } from "./jwk/helpers.js";
export { fromBase64Url } from "./jwk/helpers.js";

/** RFC 7638 thumbprint for an EC P-256 public key: required members only, in lexicographic order. */
export async function jwkThumbprint(jwk: EcPublicJwk): Promise<string> {
  const canonical = JSON.stringify({
    crv: jwk.crv,
    kty: jwk.kty,
    x: jwk.x,
    y: jwk.y,
  });
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical),
  );
  return toBase64Url(new Uint8Array(digest));
}
export { isEcPublicJwk } from "./jwk/helpers.js";
