import { russianKey } from "./search";

/** Levenshtein distance, stopping early once it exceeds `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) {
    return max + 1;
  }
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost
      );
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > max) {
      return max + 1;
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

const SHARED_PREFIX = 5;

/**
 * Whether two Russian words look alike to a learner: the same letters once
 * stress and ё are ignored, one or two letters apart (one for short words),
 * or the same first five letters (писа́ть, писа́тель). Used to keep lookalikes
 * out of multiple-choice options and apart in a session.
 */
export function isLookalike(a: string, b: string): boolean {
  const x = russianKey(a);
  const y = russianKey(b);
  if (!(x && y)) {
    return false;
  }
  if (
    x.length >= SHARED_PREFIX &&
    y.length >= SHARED_PREFIX &&
    x.slice(0, SHARED_PREFIX) === y.slice(0, SHARED_PREFIX)
  ) {
    return true;
  }
  const max = Math.min(x.length, y.length) <= 5 ? 1 : 2;
  return editDistance(x, y, max) <= max;
}
