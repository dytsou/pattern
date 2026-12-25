import {
  propDenyByDefault,
  propNoEscalation,
  propAccessNotDelegationAndChildExpiry,
  propRevokePropagates,
} from "./properties/effects.js";
export { propDenyByDefault } from "./properties/effects.js";
export { propNoEscalation } from "./properties/effects.js";
export { propAccessNotDelegationAndChildExpiry } from "./properties/effects.js";
export { propRevokePropagates } from "./properties/effects.js";

/** Run the full shipped corpus (sync + async properties). */
export async function runPropertyCorpus(opts?: {
  numRuns?: number;
}): Promise<void> {
  const n = opts?.numRuns ?? 20;
  await propDenyByDefault(n);
  await propNoEscalation(n);
  await propAccessNotDelegationAndChildExpiry(n);
  await propRevokePropagates(Math.min(n, 15));
}
