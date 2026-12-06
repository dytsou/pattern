import { encoder, PREFIX, toBase64, fromBase64 } from "./seal/helpers.js";
import { deriveKey } from "./seal/effects.js";

export async function sealToken(
  token: string,
  keys: readonly string[],
  requestId: string,
): Promise<string> {
  const secret = keys[0];
  if (secret === undefined) throw new Error("sealToken needs a key");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(requestId) },
      await deriveKey(secret, "encrypt"),
      encoder.encode(token),
    ),
  );
  return `${PREFIX}${toBase64(iv)}.${toBase64(ciphertext)}`;
}

export async function openToken(
  sealed: string,
  keys: readonly string[],
  requestId: string,
): Promise<string | null> {
  if (!sealed.startsWith(PREFIX)) return null;
  const [ivPart, ctPart] = sealed.slice(PREFIX.length).split(".");
  if (!ivPart || !ctPart) return null;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    iv = fromBase64(ivPart);
    ciphertext = fromBase64(ctPart);
  } catch {
    return null;
  }
  for (const secret of keys) {
    try {
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: encoder.encode(requestId) },
        await deriveKey(secret, "decrypt"),
        ciphertext,
      );
      return new TextDecoder().decode(plain);
    } catch {
      continue;
    }
  }
  return null;
}
