export const encoder: TextEncoder = new TextEncoder();

export const PREFIX = "v1.";

export const SALT: Uint8Array = encoder.encode("pattern-approved-token");

export const INFO: Uint8Array = encoder.encode("aes-256-gcm");

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function fromBase64(text: string): Uint8Array {
  const bin = atob(text);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}
