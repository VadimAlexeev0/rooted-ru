import type { Database } from "@rooted-ru/db";
import { user } from "@rooted-ru/db/schema/auth";
import { eq } from "drizzle-orm";

/**
 * Deletes the learner and, through the foreign keys, everything they own:
 * sessions, accounts, profile, word states, review and practice logs
 * (product spec §7.8, required by Apple). Works for anonymous learners too.
 */
export async function deleteAccount(
  db: Database,
  userId: string
): Promise<{ deleted: true }> {
  await db.delete(user).where(eq(user.id, userId));
  return { deleted: true };
}
