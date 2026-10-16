import { alphabetDrill } from "@rooted-ru/content";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from "react";

import type { AppRouterClient } from "../api";
import { drillDone, drillReducer, drillScore, newDrill } from "./alphabet";
import type { DrillState } from "./alphabet";

export interface UseAlphabetDrillOptions {
  client: AppRouterClient;
  lesson: number;
  /** Called once per finished drill, e.g. for analytics. */
  onFinished?: (state: DrillState) => void;
}

/**
 * Runs one alphabet lesson's drill and logs it as practice when it ends.
 * Practice never schedules, so a failed log is retried once and then let
 * go rather than holding the learner up.
 */
export function useAlphabetDrill({
  client,
  lesson,
  onFinished,
}: UseAlphabetDrillOptions) {
  const [state, dispatch] = useReducer(drillReducer, lesson, (index) =>
    newDrill(alphabetDrill(index), Date.now())
  );
  const finishedRef = useRef(onFinished);
  useLayoutEffect(() => {
    finishedRef.current = onFinished;
  });

  // A new lesson (Next lesson) starts a fresh drill.
  const shownLesson = useRef(lesson);
  useEffect(() => {
    if (shownLesson.current !== lesson) {
      shownLesson.current = lesson;
      dispatch({
        at: Date.now(),
        questions: alphabetDrill(lesson),
        type: "restart",
      });
    }
  }, [lesson]);

  const done = drillDone(state);
  const logged = useRef<DrillState | null>(null);
  useEffect(() => {
    if (!done || logged.current === state) {
      return;
    }
    logged.current = state;
    finishedRef.current?.(state);
    const log = () => client.practice.alphabet({ results: state.results });
    void (async () => {
      try {
        await log();
      } catch {
        try {
          await log();
        } catch {
          // Practice is never load-bearing; drop it.
        }
      }
    })();
  }, [client, done, state]);

  const pick = useCallback(
    (option: number) => dispatch({ at: Date.now(), option, type: "pick" }),
    []
  );
  const advance = useCallback(
    () => dispatch({ at: Date.now(), type: "next" }),
    []
  );
  const again = useCallback(
    () =>
      dispatch({
        at: Date.now(),
        questions: alphabetDrill(lesson),
        type: "restart",
      }),
    [lesson]
  );

  return {
    advance,
    again,
    done,
    pick,
    question: state.questions[state.index] ?? null,
    score: drillScore(state),
    state,
  };
}
