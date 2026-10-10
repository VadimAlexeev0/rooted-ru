import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const MIGRATIONS = path.resolve(
  import.meta.dirname,
  "../../packages/db/src/migrations"
);

// An in-memory SQLite database with every D1 migration applied, for checking
// seed SQL without Cloudflare.
export function migratedDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  for (const folder of readdirSync(MIGRATIONS).toSorted()) {
    db.exec(
      readFileSync(path.join(MIGRATIONS, folder, "migration.sql"), "utf-8")
    );
  }
  return db;
}
