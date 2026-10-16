import { sql } from "drizzle-orm";

import type { Database } from "./index";

/**
 * Moves an anonymous learner's study data to the account they signed up or
 * signed in with, before Better Auth deletes the anonymous user (whose rows
 * would otherwise cascade away). One batch, so it is all or nothing.
 *
 * When both have studied the same word, the more recently reviewed state
 * wins. The account's own settings and running session win over the
 * anonymous ones.
 */
export async function moveLearnerData(
  db: Database,
  fromUserId: string,
  toUserId: string
): Promise<void> {
  if (fromUserId === toUserId) {
    return;
  }
  const from = fromUserId;
  const to = toUserId;
  await db.batch([
    db.run(
      sql`delete from user_word_state where user_id = ${to} and word_id in (select a.word_id from user_word_state a where a.user_id = ${from} and a.last_review > user_word_state.last_review)`
    ),
    db.run(
      sql`update or ignore user_word_state set user_id = ${to} where user_id = ${from}`
    ),
    db.run(
      sql`update or ignore learner_profile set user_id = ${to} where user_id = ${from}`
    ),
    db.run(
      sql`update study_session set status = 'expired' where user_id = ${from} and status = 'active' and exists (select 1 from study_session s where s.user_id = ${to} and s.status = 'active')`
    ),
    db.run(
      sql`update study_session set user_id = ${to} where user_id = ${from}`
    ),
    db.run(sql`update review_log set user_id = ${to} where user_id = ${from}`),
    db.run(
      sql`update or ignore study_queue set user_id = ${to} where user_id = ${from}`
    ),
    db.run(
      sql`update practice_log set user_id = ${to} where user_id = ${from}`
    ),
    db.run(
      sql`update or ignore saved_word set user_id = ${to} where user_id = ${from}`
    ),
    db.run(sql`update word_report set user_id = ${to} where user_id = ${from}`),
    // A purchase made as a guest goes with them; the account's own wins.
    db.run(
      sql`update or ignore entitlement set user_id = ${to} where user_id = ${from}`
    ),
  ]);
}
