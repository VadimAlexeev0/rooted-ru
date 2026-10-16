import type { DrillQuestion } from "@rooted-ru/content";

// The alphabet drill's state (product spec §7.1.1), shared by web and
// native. One pick per question; the first pick is the one that counts.

export interface DrillState {
  questions: DrillQuestion[];
  index: number;
  /** The option picked on the current question, until Next. */
  picked: number | null;
  results: { correct: boolean; durationMs: number }[];
  /** When the current question was shown, for durationMs. */
  shownAt: number;
}

export type DrillAction =
  | { type: "pick"; option: number; at: number }
  | { type: "next"; at: number }
  | { type: "restart"; questions: DrillQuestion[]; at: number };

export const newDrill = (
  questions: DrillQuestion[],
  at: number
): DrillState => ({
  index: 0,
  picked: null,
  questions,
  results: [],
  shownAt: at,
});

export function drillReducer(
  state: DrillState,
  action: DrillAction
): DrillState {
  switch (action.type) {
    case "pick": {
      const question = state.questions[state.index];
      if (!question || state.picked !== null) {
        return state;
      }
      return {
        ...state,
        picked: action.option,
        results: [
          ...state.results,
          {
            correct: action.option === question.answer,
            durationMs: Math.max(0, action.at - state.shownAt),
          },
        ],
      };
    }
    case "next": {
      if (state.picked === null) {
        return state;
      }
      return {
        ...state,
        index: state.index + 1,
        picked: null,
        shownAt: action.at,
      };
    }
    case "restart": {
      return newDrill(action.questions, action.at);
    }
    default: {
      return state;
    }
  }
}

export const drillDone = (state: DrillState) =>
  state.questions.length > 0 && state.index >= state.questions.length;

export const drillScore = (state: DrillState) =>
  state.results.filter((result) => result.correct).length;
