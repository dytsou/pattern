import { describe, expect, it } from "vitest";
import { createRateLimiter, MemoryCounterStore } from "../ratelimit/index.js";

function clock(start: number) {
  let t = start;
  return { now: () => t, advance: (s: number) => (t += s) };
}

describe("createRateLimiter", () => {
  it("allows up to the limit in a window, then refuses", async () => {
    const c = clock(1_000);
    const limiter = createRateLimiter({
      store: new MemoryCounterStore(c.now),
      limit: 2,
      windowSeconds: 60,
      now: c.now,
    });
    expect((await limiter.hit("a")).allowed).toBe(true);
    expect((await limiter.hit("a")).allowed).toBe(true);
    const third = await limiter.hit("a");
    expect(third).toMatchObject({ allowed: false, count: 3, limit: 2 });
  });

  it("starts a fresh count in the next window", async () => {
    const c = clock(1_000);
    const limiter = createRateLimiter({
      store: new MemoryCounterStore(c.now),
      limit: 1,
      windowSeconds: 60,
      now: c.now,
    });
    expect((await limiter.hit("a")).allowed).toBe(true);
    expect((await limiter.hit("a")).allowed).toBe(false);
    c.advance(60);
    expect((await limiter.hit("a")).allowed).toBe(true);
  });

  it("counts keys separately", async () => {
    const c = clock(1_000);
    const limiter = createRateLimiter({
      store: new MemoryCounterStore(c.now),
      limit: 1,
      windowSeconds: 60,
      now: c.now,
    });
    expect((await limiter.hit("a")).allowed).toBe(true);
    expect((await limiter.hit("b")).allowed).toBe(true);
  });

  it("reports the seconds until the window resets", async () => {
    const c = clock(1_000 * 60 + 15);
    const limiter = createRateLimiter({
      store: new MemoryCounterStore(c.now),
      limit: 0,
      windowSeconds: 60,
      now: c.now,
    });
    expect((await limiter.hit("a")).retryAfter).toBe(45);
  });

  it("prefixes stored keys", async () => {
    const seen: string[] = [];
    const store = {
      increment: (key: string) => {
        seen.push(key);
        return Promise.resolve(1);
      },
    };
    const limiter = createRateLimiter({
      store,
      limit: 5,
      windowSeconds: 60,
      prefix: "login:",
      now: () => 1_000,
    });
    await limiter.hit("1.2.3.4");
    expect(seen).toEqual([`login:1.2.3.4:${Math.floor(1_000 / 60)}`]);
  });
});

describe("MemoryCounterStore", () => {
  it("drops expired counters", async () => {
    let t = 100;
    const store = new MemoryCounterStore(() => t);
    await store.increment("old", 150);
    t = 200;
    expect(await store.increment("new", 300)).toBe(1);
    expect(await store.increment("old", 350)).toBe(1);
  });
});
