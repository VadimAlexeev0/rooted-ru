import { ORPCError } from "@orpc/server";

/** Reasons a study call is refused, sent as the error message for the client. */
export type StudyConflict =
  | "already-answered"
  | "already-corrected"
  | "not-next"
  | "nothing-to-study"
  | "session-closed"
  | "session-expired"
  | "state-changed"
  | "too-late";

export const conflict = (reason: StudyConflict) =>
  new ORPCError("CONFLICT", { data: { reason }, message: reason });

export const notFound = () => new ORPCError("NOT_FOUND");

export const badRequest = (message: string) =>
  new ORPCError("BAD_REQUEST", { message });

/** The D1 or SQLite message of an error a failed batch threw. */
function messageOf(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth += 1) {
    if (current instanceof Error) {
      parts.push(current.message);
      current = current.cause;
    } else {
      parts.push(String(current));
      break;
    }
  }
  return parts.join(" | ");
}

/** The batch failed on a UNIQUE constraint of the given table. */
export const isUniqueViolation = (error: unknown, table: string) =>
  messageOf(error).includes(`UNIQUE constraint failed: ${table}.`);

/**
 * A guarded write matched no row: the review_log row it carries read
 * state_applied back as null (see the review_log schema).
 */
export const isStaleWrite = (error: unknown) =>
  messageOf(error).includes(
    "NOT NULL constraint failed: review_log.state_applied"
  ) || isUniqueViolation(error, "user_word_state");
