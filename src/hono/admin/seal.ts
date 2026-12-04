const encoder = new TextEncoder();
const PREFIX = "v1.";
const SALT = encoder.encode("pattern-approved-token");
const INFO = encoder.encode("aes-256-gcm");

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(text: string): Uint8Array {
  const bin = atob(text);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

async function deriveKey(secret: string, usage: "encrypt" | "decrypt") {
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
