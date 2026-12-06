export function finiteEpoch(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** True when the token's stamped epoch is a finite number matching the store. */
export function epochAllows(
  claimsEpoch: unknown,
  currentEpoch: number,
): boolean {
  return (
    typeof claimsEpoch === "number" &&
    Number.isFinite(claimsEpoch) &&
    claimsEpoch === currentEpoch
  );
}
