import type { Session } from "@rooted-ru/auth";
import type { Database } from "@rooted-ru/db";

export interface Context {
  session: Session | null;
  db: Database;
  /**
   * Whether Premium features check the learner's entitlement. Off until
   * payments launch (plan M10), so nothing is locked behind a store that
   * can't sell yet.
   */
  premiumEnforced: boolean;
}
