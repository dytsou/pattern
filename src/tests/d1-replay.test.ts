import { describe, expect, it } from "vitest";
import { D1ReplayStore } from "../d1/index.js";
import { migratedDb, sqliteD1 } from "./helpers/d1-sqlite.js";

describe("D1ReplayStore", () => {
  it("accepts a jti once, across concurrent callers", async () => {
    const store = new D1ReplayStore(
      sqliteD1(migratedDb("0004_pattern_dpop_jti.sql")),
    );
    const results = await Promise.all(
      Array.from({ length: 8 }, () => store.markOnce("proof-1", 10_000)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("purges only entries that have expired", async () => {
    const db = migratedDb("0004_pattern_dpop_jti.sql");
    const store = new D1ReplayStore(sqliteD1(db));
    await store.markOnce("old", 100);
    await store.markOnce("new", 500);
    await store.purgeExpired(200);
    const rows = db
      .prepare("SELECT jti FROM pattern_dpop_jti ORDER BY jti")
      .all() as { jti: string }[];
    expect(rows.map((r) => r.jti)).toEqual(["new"]);
  });
});
