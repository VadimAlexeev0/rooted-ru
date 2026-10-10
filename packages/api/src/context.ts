import type { Session } from "@rooted-ru/auth";
import type { Database } from "@rooted-ru/db";

export interface Context {
  session: Session | null;
  db: Database;
}
