import { describe, expect, it } from "vitest";
import {
  propAccessNotDelegationAndChildExpiry,
  propDenyByDefault,
  propNoEscalation,
  propRevokePropagates,
} from "../properties.js";

describe("properties", () => {
  it("prop_denyByDefault: empty grants never allow", async () => {
    await expect(propDenyByDefault()).resolves.toBeUndefined();
  });

  it("prop_noEscalation: intersect never widens", async () => {
    await expect(propNoEscalation()).resolves.toBeUndefined();
  });

  it("prop_accessNotDelegation + childExpiryLEParent", async () => {
    await expect(
      propAccessNotDelegationAndChildExpiry(),
    ).resolves.toBeUndefined();
  });

  it("prop_revokePropagates: cascade denies descendants", async () => {
    await expect(propRevokePropagates()).resolves.toBeUndefined();
  });
});
