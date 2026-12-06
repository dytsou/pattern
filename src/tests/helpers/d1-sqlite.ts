import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { D1Like } from "../../d1/types.js";

const migrationsDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../migrations",
);

export function sqliteD1(db: DatabaseSync): D1Like {
  return {
    prepare(query) {
      const stmt = db.prepare(query);
      return {
        bind(...values) {
          const params = values as SQLInputValue[];
          return {
            first: <T>() =>
              Promise.resolve((stmt.get(...params) ?? null) as T | null),
            run: () => {
              const result = stmt.run(...params);
              return Promise.resolve({
                meta: { changes: Number(result.changes) },
              });
            },
            all: <T>() =>
              Promise.resolve({ results: stmt.all(...params) as T[] }),
          };
        },
      };
    },
  };
}

export function migratedDb(...files: string[]): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const file of files) {
    db.exec(readFileSync(join(migrationsDir, file), "utf8"));
  }
  return db;
}
