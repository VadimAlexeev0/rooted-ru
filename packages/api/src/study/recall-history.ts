import type { StoredWordState } from "@rooted-ru/db/schema/study";
import { recallToday } from "@rooted-ru/study-engine";
import type { EngineConfig, WordState } from "@rooted-ru/study-engine";

import { loadWordState } from "./state";
import { endOfLocalDay } from "./time";

const DAY_MS = 86_400_000;

/** How many days the Today sparkline covers. */
export const SPARK_DAYS = 30;

/**
 * The end of each of the last `days` local days, oldest first, with now in
 * place of today's end. Today and Progress chart recall at these instants.
 */
export function dayInstants(now: Date, timeZone: string, days: number): Date[] {
  return Array.from({ length: days }, (_, index) =>
    index === days - 1
      ? now
      : endOfLocalDay(
          new Date(now.getTime() - (days - 1 - index) * DAY_MS),
          timeZone
        )
  );
}

/** One logged state change: what the word's state was before it. */
export interface LoggedChange {
  wordId: number;
  before: StoredWordState | null;
  reviewedAt: Date;
}

/**
 * "Words you'd likely recall" at each instant (ascending), for the Today
 * sparkline (product spec §7.2).
 *
 * Rebuilt from the recent review log rather than all of it: starting from
 * the current states, it walks back through the changes (newest first) and
 * puts each word back to its `before` state once an instant is earlier than
 * the change. Undos are logged with their own `before`, so they unwind the
 * same way.
 */
export function recallHistory(
  current: ReadonlyMap<number, WordState>,
  changesNewestFirst: readonly LoggedChange[],
  instants: readonly Date[],
  config: EngineConfig
): number[] {
  const states = new Map(current);
  const points: number[] = [];
  let next = 0;
  for (const at of instants.toReversed()) {
    while (
      next < changesNewestFirst.length &&
      (changesNewestFirst[next]?.reviewedAt.getTime() ?? 0) > at.getTime()
    ) {
      const change = changesNewestFirst[next];
      next += 1;
      if (change?.before) {
        states.set(change.wordId, loadWordState(change.before));
      } else if (change) {
        states.delete(change.wordId);
      }
    }
    points.push(Math.round(recallToday(states.values(), at, config)));
  }
  return points.toReversed();
}
