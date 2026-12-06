/** Functions with side effects: store access, randomness, keys, the clock, or logging. Pure code lives in helpers.ts. */
import { encoder, SALT, INFO } from "./helpers.js";

export async function deriveKey(
  secret: string,
  usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: SALT, info: INFO },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}
