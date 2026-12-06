const MIN_TTL = 60;

export function expiryOptions(
  expiresAt: number,
  now: number = Date.now(),
): { expiration: number } | { expirationTtl: number } {
  const floor = Math.floor(now / 1000) + MIN_TTL;
  return expiresAt >= floor
    ? { expiration: expiresAt }
    : { expirationTtl: MIN_TTL };
}
