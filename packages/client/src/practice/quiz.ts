import type { QuizQuestion } from "@rooted-ru/api/practice/types";

// A quiz round (docs/practice-modes.md): one question at a time, a pick,
// the answer shown, then Continue. Pure, so web and native share it.

export interface QuizResult {
  wordId: number;
  correct: boolean;
  durationMs: number;
}

export interface QuizState {
  questions: QuizQuestion[];
  index: number;
  /** The option (choice) or letter index (stress) picked, until Continue. */
  picked: number | null;
  results: QuizResult[];
  /** When the current question was shown. */
  shownAt: number;
  startedAt: number;
  finishedAt: number | null;
}

export type QuizAction =
  | { type: "pick"; index: number; at: number }
  | { type: "next"; at: number };

export function newQuiz(
  questions: readonly QuizQuestion[],
  at: number
): QuizState {
  return {
    finishedAt: questions.length === 0 ? at : null,
    index: 0,
    picked: null,
    questions: [...questions],
    results: [],
    shownAt: at,
    startedAt: at,
  };
}

/** Whether a pick answers the question. */
export function isRight(question: QuizQuestion, pick: number): boolean {
  return question.answers.includes(pick);
}

export function quizReducer(state: QuizState, action: QuizAction): QuizState {
  const question = state.questions[state.index];
  if (!question || state.finishedAt !== null) {
    return state;
  }
  if (action.type === "pick") {
    if (state.picked !== null) {
      return state;
    }
    if (question.kind === "stress" && !question.vowels.includes(action.index)) {
      return state;
    }
    return {
      ...state,
      picked: action.index,
      results: [
        ...state.results,
        {
          correct: isRight(question, action.index),
          durationMs: Math.max(0, Math.round(action.at - state.shownAt)),
          wordId: question.wordId,
        },
      ],
    };
  }
  if (state.picked === null) {
    return state;
  }
  const index = state.index + 1;
  return {
    ...state,
    finishedAt: index >= state.questions.length ? action.at : null,
    index,
    picked: null,
    shownAt: action.at,
  };
}

/** Questions answered right. */
export function quizScore(state: QuizState): number {
  return state.results.filter((result) => result.correct).length;
}

/** The questions answered wrong, for the recap. */
export function quizMisses(state: QuizState): QuizQuestion[] {
  return state.results.flatMap((result, index) => {
    const question = state.questions[index];
    return !result.correct && question ? [question] : [];
  });
}

/** The answer as text: the right option, or the word with its stress. */
export function answerText(question: QuizQuestion): string {
  if (question.kind === "choice") {
    return question.options[question.answers[0] ?? 0] ?? "";
  }
  const at = question.answers[0] ?? -1;
  return `${question.text.slice(0, at + 1)}́${question.text.slice(at + 1)}`;
}
