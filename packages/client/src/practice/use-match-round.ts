import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from "react";

import type { AppRouterClient } from "../api";
import { isPremiumRequired } from "../billing/gate";
import { matchReducer, matchResults, newMatch } from "./match";
import type { MatchAction, MatchSide, MatchState, MatchWord } from "./match";

export interface UseMatchRoundOptions {
  client: AppRouterClient;
  /** Called once per finished round, e.g. for analytics. */
  onFinished?: (state: MatchState) => void;
}

export type MatchLoad = "loading" | "ready" | "empty" | "error" | "locked";

interface RoundState {
  load: MatchLoad;
  game: MatchState;
}

type RoundAction =
  | { type: "loading" }
  | { type: "dealt"; words: MatchWord[]; at: number }
  | { type: "failed"; locked: boolean }
  | MatchAction;

function roundReducer(state: RoundState, action: RoundAction): RoundState {
  switch (action.type) {
    case "loading": {
      return { ...state, load: "loading" };
    }
    case "dealt": {
      return {
        game: newMatch(action.words, action.at),
        load: action.words.length > 0 ? "ready" : "empty",
      };
    }
    case "failed": {
      // A free learner once Premium is enforced: the paywall, not an error.
      return { ...state, load: action.locked ? "locked" : "error" };
    }
    default: {
      return { ...state, game: matchReducer(state.game, action) };
    }
  }
}

const INITIAL: RoundState = { game: newMatch([], 0), load: "loading" };

/**
 * Deals Match rounds from the API, runs the game and logs each finished
 * round to practice_log. Practice never schedules, so a failed log is
 * retried once and then let go rather than blocking the learner.
 */
export function useMatchRound({ client, onFinished }: UseMatchRoundOptions) {
  const [state, dispatch] = useReducer(roundReducer, INITIAL);
  const stateRef = useRef(state);
  const finishedRef = useRef(onFinished);
  useLayoutEffect(() => {
    stateRef.current = state;
    finishedRef.current = onFinished;
  });
  const alive = useRef(true);

  const deal = useCallback(async () => {
    try {
      const { words } = await client.practice.match();
      if (alive.current) {
        dispatch({ at: Date.now(), type: "dealt", words });
      }
    } catch (error) {
      if (alive.current) {
        dispatch({ locked: isPremiumRequired(error), type: "failed" });
      }
    }
  }, [client]);

  useEffect(() => {
    alive.current = true;
    void deal();
    return () => {
      alive.current = false;
    };
  }, [deal]);

  const log = useCallback(
    async (game: MatchState) => {
      const results = matchResults(game);
      for (let tries = 0; tries < 2; tries += 1) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- one sequential retry
          await client.practice.log({ mode: "match", results });
          break;
        } catch {
          // Practice is best effort; try once more, then move on.
        }
      }
      finishedRef.current?.(game);
    },
    [client]
  );

  const pick = useCallback(
    (side: MatchSide, id: number) => {
      const action: MatchAction = { at: Date.now(), id, side, type: "pick" };
      const before = stateRef.current.game;
      const next = matchReducer(before, action);
      dispatch(action);
      if (next.finishedAt !== null && before.finishedAt === null) {
        void log(next);
      }
    },
    [log]
  );

  const again = useCallback(() => {
    dispatch({ type: "loading" });
    void deal();
  }, [deal]);

  return { again, game: state.game, load: state.load, pick };
}
