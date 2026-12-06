import { describe, expect, it } from "vitest";
import { D1CounterStore } from "../d1/index.js";
import { createRateLimiter } from "../ratelimit/index.js";
import { migratedDb, sqliteD1 } from "./helpers/d1-sqlite.js";

const MIGRATION = "0003_pattern_counters.sql";

function newStore(db = migratedDb(MIGRATION)) {
  return new D1CounterStore(sqliteD1(db));
}

describe("D1CounterStore", () => {
  it("returns a distinct count for every concurrent increment on one key", async () => {
    const store = newStore();
    const counts = await Promise.all(
      Array.from({ length: 20 }, () => store.increment("k", 10_000)),
    );
    expect(new Set(counts).size).toBe(20);
    expect(Math.max(...counts)).toBe(20);
  });

  it("enforces a limit across concurrent requests", async () => {
    const limiter = createRateLimiter({
      store: newStore(),
      limit: 5,
      windowSeconds: 60,
      now: () => 1_000,
    });
    const hits = await Promise.all(
      Array.from({ length: 12 }, () => limiter.hit("203.0.113.7")),
    );
    expect(hits.filter((h) => h.allowed)).toHaveLength(5);
  });

  it("purges only counters that have expired", async () => {
    const db = migratedDb(MIGRATION);
    const store = newStore(db);
    await store.increment("old", 100);
    await store.increment("new", 500);
    await store.purgeExpired(200);
    const rows = db
      .prepare("SELECT k FROM pattern_counters ORDER BY k")
      .all() as { k: string }[];
    expect(rows.map((r) => r.k)).toEqual(["new"]);
  });
});
