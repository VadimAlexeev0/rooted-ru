// Copy for taking a word out of rounds, shared by web and native.

export type PauseReason = "paused" | "known" | "today";

/** What a paused word's detail page says about it. */
export function pausedLine(reason: PauseReason): string {
  if (reason === "known") {
    return "Marked as known. It won’t come up in rounds.";
  }
  if (reason === "today") {
    return "Skipped for today. It’s back tomorrow.";
  }
  return "Paused. It won’t come up in rounds.";
}

/** The short label for a paused word in a list. */
export const PAUSE_LABELS: Record<PauseReason, string> = {
  known: "Known",
  paused: "Paused",
  today: "Skipped today",
};

/** Shown on a card, after the answer, for a word that keeps slipping. */
export const LEECH_HINT = "This one keeps slipping.";

/** Word detail's note for a word forgotten again and again. */
export function leechLine(lapses: number): string {
  return `Forgotten ${lapses} times after you learned it. The examples and phrases below can help it stick, or pause it for a while: it keeps its progress.`;
}

/** Whether another round's worth of reviews is waiting behind this one. */
export function backlogLine(
  next: { reviews: number; learning: number; waiting: number } | null
): string | null {
  if (!next || next.waiting <= next.reviews + next.learning) {
    return null;
  }
  return `${next.waiting} words are due. Each round takes the ones you’re likeliest to forget first, and nothing is lost by taking a few days to catch up.`;
}
