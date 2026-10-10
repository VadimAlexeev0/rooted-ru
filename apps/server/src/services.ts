import { createAuth as createConfiguredAuth } from "@rooted-ru/auth";
import { createDb } from "@rooted-ru/db";
import type { Database } from "@rooted-ru/db";

import { ENV } from "./env.server";

export function getDb(): Database {
  return createDb(ENV);
}

export function createAuth(database: Database = getDb()) {
  return createConfiguredAuth(ENV, database);
}
