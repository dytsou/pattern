import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_SECRET } from "./helpers/secret.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("memory store warning", () => {
  it("warns once when no store is given", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { createPattern } = await import("../pattern.js");
    await createPattern({ secret: TEST_SECRET });
    await createPattern({ secret: TEST_SECRET });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("lost");
  });

  it("stays quiet when a store is given", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { createPattern } = await import("../pattern.js");
    const { MemoryTokenStore } = await import("../store/memory.js");
    await createPattern({ secret: TEST_SECRET, store: new MemoryTokenStore() });
    expect(warn).not.toHaveBeenCalled();
  });
});
