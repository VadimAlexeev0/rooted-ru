// What a screen reader hears after an answer, shared by web and native. The
// card shows it with colour, icons and position; this says it in words.

interface Graded {
  correct: boolean | null;
  correctOption: number | null;
  typed: "exact" | "slip" | "wrong" | null;
}

/** "Right.", or what the answer was, after a Check, Listen or Type card. */
export function feedbackLine(
  result: Graded,
  options: readonly { gloss: string | null }[],
  lemma: string
): string {
  if (result.typed === "exact" || result.correct === true) {
    return "Right.";
  }
  if (result.typed === "slip") {
    return `Nearly. The word is ${lemma}.`;
  }
  if (result.typed === "wrong") {
    return `The word is ${lemma}.`;
  }
  const gloss =
    result.correctOption === null ? null : options[result.correctOption]?.gloss;
  return gloss ? `Not quite. It means ${gloss}.` : "Not quite.";
}
