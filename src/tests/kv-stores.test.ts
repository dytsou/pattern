import { afterEach, describe, expect, it, vi } from "vitest";
import { KvCounterStore, KvReplayStore } from "../kv/index.js";
import { createRateLimiter } from "../ratelimit/index.js";
import { FakeKv } from "./helpers/fake-kv.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("KvCounterStore", () => {
  it("counts sequential increments and stores the window's end as expiry", async () => {
    const kv = new FakeKv();
    const store = new KvCounterStore(kv);
    const end = Math.floor(Date.now() / 1000) + 120;
    expect(await store.increment("a", end)).toBe(1);
    expect(await store.increment("a", end)).toBe(2);
    expect(kv.entries.get("pattern:ctr:a")?.expiresAt).toBe(end);
  });

  it("uses the minimum KV TTL when the window ends too soon", async () => {
    const kv = new FakeKv();
    const store = new KvCounterStore(kv);
    const now = Math.floor(Date.now() / 1000);
    await store.increment("soon", now + 5);
    expect(kv.entries.get("pattern:ctr:soon")?.expiresAt).toBe(now + 60);
  });

  it("enforces a limit for sequential requests", async () => {
    const limiter = createRateLimiter({
      store: new KvCounterStore(new FakeKv()),
      limit: 2,
      windowSeconds: 60,
      now: () => 1_000,
    });
    expect((await limiter.hit("c")).allowed).toBe(true);
    expect((await limiter.hit("c")).allowed).toBe(true);
    expect((await limiter.hit("c")).allowed).toBe(false);
  });

  it("documents that concurrent increments are not atomic and can repeat a count", async () => {
    const store = new KvCounterStore(new FakeKv());
    const counts = await Promise.all(
      Array.from({ length: 10 }, () => store.increment("race", 10_000_000_000)),
    );
    expect(new Set(counts).size).toBeLessThan(10);
  });
});

describe("KvReplayStore", () => {
  it("accepts a proof id once", async () => {
    const store = new KvReplayStore(new FakeKv());
    expect(await store.markOnce("p1", 10_000_000_000)).toBe(true);
    expect(await store.markOnce("p1", 10_000_000_000)).toBe(false);
  });

  it("accepts an id again once its entry has expired", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_800_000_000_000);
    const store = new KvReplayStore(new FakeKv());
    const expires = Math.floor(Date.now() / 1000) + 100;
    expect(await store.markOnce("p2", expires)).toBe(true);
    vi.setSystemTime(1_800_000_000_000 + 200_000);
    expect(await store.markOnce("p2", expires + 300)).toBe(true);
  });

  it("documents that concurrent first uses are not atomic and can all pass", async () => {
    const store = new KvReplayStore(new FakeKv());
    const results = await Promise.all(
      Array.from({ length: 5 }, () => store.markOnce("race", 10_000_000_000)),
    );
    expect(results.filter(Boolean).length).toBeGreaterThan(1);
  });
});
