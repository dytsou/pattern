import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  createRateLimiter,
  D1CounterStore,
  type D1Like,
} from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const migration = readFileSync(
  join(here, "../migrations/0001_pattern_counters.sql"),
  "utf8",
);

function sqliteD1(db: DatabaseSync): D1Like {
  return {
    prepare(query) {
      const stmt = db.prepare(query);
      return {
        bind(...values) {
          const params = values as SQLInputValue[];
          return {
            first: <T>() =>
              Promise.resolve((stmt.get(...params) ?? null) as T | null),
            run: () => Promise.resolve(stmt.run(...params)),
          };
        },
      };
    },
  };
}

function newStore() {
  const db = new DatabaseSync(":memory:");
  db.exec(migration);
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
    const db = new DatabaseSync(":memory:");
    db.exec(migration);
    const store = new D1CounterStore(sqliteD1(db));
    await store.increment("old", 100);
    await store.increment("new", 500);
    await store.purgeExpired(200);
    const rows = db
      .prepare("SELECT k FROM pattern_counters ORDER BY k")
      .all() as { k: string }[];
    expect(rows.map((r) => r.k)).toEqual(["new"]);
  });
});
