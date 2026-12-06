import {
  type EcPublicJwk,
  fromBase64Url,
  isEcPublicJwk,
  toBase64Url,
} from "./jwk.js";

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

const encoder = new TextEncoder();

async function accessTokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return toBase64Url(new Uint8Array(digest));
}

function parseJson(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(
      new TextDecoder().decode(fromBase64Url(part)),
    );
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function sameTarget(htu: string, url: string): boolean {
  try {
    const a = new URL(htu);
    const b = new URL(url);
    return a.origin === b.origin && a.pathname === b.pathname;
  } catch {
    return false;
  }
}

export async function verifyProof(
  proof: string,
  input: ProofInput,
): Promise<ProofResult> {
  const parts = proof.split(".");
  if (parts.length !== 3) return { ok: false, reason: "invalid_proof" };
  const [headerPart, payloadPart, signaturePart] = parts as [
    string,
    string,
    string,
  ];

  const header = parseJson(headerPart);
  const payload = parseJson(payloadPart);
  if (!header || !payload) return { ok: false, reason: "invalid_proof" };
  if (header.typ !== "dpop+jwt" || header.alg !== "ES256") {
    return { ok: false, reason: "invalid_proof" };
  }
  if (!isEcPublicJwk(header.jwk)) return { ok: false, reason: "invalid_proof" };
  const jwk = header.jwk;

  let signature: Uint8Array;
  try {
    signature = fromBase64Url(signaturePart);
  } catch {
    return { ok: false, reason: "invalid_proof" };
  }
  if (signature.length !== 64) return { ok: false, reason: "invalid_proof" };

  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
  } catch {
    return { ok: false, reason: "invalid_proof" };
  }
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    signature,
    encoder.encode(`${headerPart}.${payloadPart}`),
  );
  if (!valid) return { ok: false, reason: "invalid_proof" };

  if (typeof payload.jti !== "string" || payload.jti === "") {
    return { ok: false, reason: "invalid_proof" };
  }
  if (typeof payload.htm !== "string" || typeof payload.htu !== "string") {
    return { ok: false, reason: "invalid_proof" };
  }
  if (payload.htm !== input.method || !sameTarget(payload.htu, input.url)) {
    return { ok: false, reason: "proof_mismatch" };
  }
  if (typeof payload.iat !== "number" || !Number.isInteger(payload.iat)) {
    return { ok: false, reason: "invalid_proof" };
  }
  const age = input.nowSeconds - payload.iat;
  if (age > input.maxAgeSeconds || -age > input.clockSkewSeconds) {
    return { ok: false, reason: "proof_stale" };
  }
  if (typeof payload.ath !== "string")
    return { ok: false, reason: "invalid_proof" };
  if (payload.ath !== (await accessTokenHash(input.accessToken))) {
    return { ok: false, reason: "ath_mismatch" };
  }

  return { ok: true, jwk, jti: payload.jti };
}
