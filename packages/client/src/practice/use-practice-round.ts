import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from "react";

import type { AppRouterClient } from "../api";
import { isPremiumRequired } from "../billing/gate";
import type { PracticeMode, PracticeRound } from "./modes";

export type RoundLoad = "loading" | "ready" | "empty" | "error" | "locked";

export interface RoundSummary {
  mode: PracticeMode;
  questions: number;
  first_try: number;
  duration_ms: number;
}

export interface RoundResult {
  wordId: number;
  correct: boolean;
  durationMs?: number;
}

export interface UsePracticeRoundOptions {
  client: AppRouterClient;
  mode: PracticeMode;
  /** Called once per finished round, e.g. for analytics. */
  onFinished?: (summary: RoundSummary) => void;
}

const isEmpty = (round: PracticeRound) =>
  round.kind === "match"
    ? round.boards.length === 0
    : round.questions.length === 0;

interface RoundState {
  load: RoundLoad;
  round: PracticeRound | null;
  /** Bumped per deal, so a screen can restart its game for a new round. */
  deal: number;
}

type RoundAction =
  | { type: "loading" }
  | { type: "dealt"; round: PracticeRound }
  | { type: "failed"; load: "locked" | "error" };

function roundReducer(state: RoundState, action: RoundAction): RoundState {
  if (action.type === "loading") {
    return { ...state, load: "loading" };
  }
  if (action.type === "failed") {
    return { ...state, load: action.load };
  }
  return {
    deal: state.deal + 1,
    load: isEmpty(action.round) ? "empty" : "ready",
    round: action.round,
  };
}

/**
 * Deals rounds of any practice mode (docs/practice-modes.md) and logs each
 * finished one to practice_log. Practice never schedules, so a failed log is
 * retried once and then let go rather than blocking the learner. The game
 * itself (quiz or Match boards) runs in the screen with its own reducer.
 */
export function usePracticeRound({
  client,
  mode,
  onFinished,
}: UsePracticeRoundOptions) {
  const [{ deal, load, round }, dispatch] = useReducer(roundReducer, {
    deal: 0,
    load: "loading",
    round: null,
  });
  const finishedRef = useRef(onFinished);
  useLayoutEffect(() => {
    finishedRef.current = onFinished;
  });
  const alive = useRef(true);

  const fetchRound = useCallback(async () => {
    try {
      const next = await client.practice.round({ mode });
      if (alive.current) {
        dispatch({ round: next, type: "dealt" });
      }
    } catch (error) {
      if (alive.current) {
        // A free learner once Premium is enforced: the paywall, not an error.
        dispatch({
          load: isPremiumRequired(error) ? "locked" : "error",
          type: "failed",
        });
      }
    }
  }, [client, mode]);

  useEffect(() => {
    alive.current = true;
    void fetchRound();
    return () => {
      alive.current = false;
    };
  }, [fetchRound]);

  const finish = useCallback(
    async (results: readonly RoundResult[], durationMs: number) => {
      finishedRef.current?.({
        duration_ms: durationMs,
        first_try: results.filter((result) => result.correct).length,
        mode,
        questions: results.length,
      });
      if (results.length === 0) {
        return;
      }
      for (let tries = 0; tries < 2; tries += 1) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- one sequential retry
          await client.practice.log({ mode, results: [...results] });
          break;
        } catch {
          // Practice is best effort; try once more, then move on.
        }
      }
    },
    [client, mode]
  );

  const again = useCallback(() => {
    dispatch({ type: "loading" });
    void fetchRound();
  }, [fetchRound]);

  return { again, deal, finish, load, round };
}
