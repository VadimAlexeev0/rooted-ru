import type { Session } from "@rooted-ru/auth";
import type { Database } from "@rooted-ru/db";

export type Context = {
  session: Session | null;
  db: Database;
};
