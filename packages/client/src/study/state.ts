import type {
  AnswerResult,
  CardAnswer,
  CardWord,
  SessionView,
  StudyCard,
} from "../api";
import type { LoadProblem } from "../online";

// Session state shared by web and native (plan §3): what card is up, whether
// it's revealed, the answer being saved, check feedback, undo and the tallies
// for the end screen. A pure reducer, so both clients behave the same and it
// can be tested without React.

export type SaveStatus = "idle" | "saving" | "retrying";

export interface AnsweredCard {
  seq: number;
  wordId: number;
  prompt: StudyCard["prompt"];
  rating: AnswerResult["rating"];
  /** Intro cards: whether the learner chose "Learn it" or "I know this". */
  introChoice: "learn" | "know" | null;
  /** The word's stage before and after this answer. */
  previousStage: AnswerResult["stage"];
  stage: AnswerResult["stage"];
}

export interface StudyState {
  status: "loading" | "studying" | "complete" | "expired" | "error";
  sessionId: string;
  cards: StudyCard[];
  words: Record<number, CardWord>;
  /** Recall cards start hidden; Show reveals the meaning. */
  revealed: boolean;
  /** Attempt numbers by card seq: 1 once a card's answer was undone. */
  attempts: Record<number, number>;
  pending: { seq: number; attempt: number; answer: CardAnswer } | null;
  save: SaveStatus;
  /**
   * The result of a Check, Listen or Type card, shown until the learner
   * moves on: the option picked, or the answer typed.
   */
  feedback: {
    seq: number;
    choice: number | null;
    typed: string | null;
    result: AnswerResult;
  } | null;
  /** The latest answer, while it can still be undone. */
  undo: { seq: number; at: number } | null;
  answered: AnsweredCard[];
  error: string | null;
  /** Why the round stopped with an error, for what to tell the learner. */
  problem: LoadProblem | null;
}

export type StudyAction =
  | { type: "loaded"; session: SessionView }
  | { type: "reveal" }
  | { type: "submit"; answer: CardAnswer }
  | { type: "retrying" }
  | {
      type: "saved";
      seq: number;
      answer: CardAnswer;
      result: AnswerResult;
      at: number;
    }
  | { type: "advance" }
  | { type: "undone"; seq: number; session: SessionView }
  | { type: "setAside"; session: SessionView }
  | { type: "expired" }
  | { type: "failed"; error: string; problem: LoadProblem }
  | { type: "restart" };

export const initialStudyState = (sessionId: string): StudyState => ({
  answered: [],
  attempts: {},
  cards: [],
  error: null,
  feedback: null,
  pending: null,
  problem: null,
  revealed: false,
  save: "idle",
  sessionId,
  status: "loading",
  undo: null,
  words: {},
});

const bySortKey = (a: StudyCard, b: StudyCard) => a.sortKey - b.sortKey;

/** The card to show: the first unanswered one, unless feedback is still up. */
export function currentCard(state: StudyState): StudyCard | null {
  if (state.feedback) {
    return state.cards.find((c) => c.seq === state.feedback?.seq) ?? null;
  }
  return state.cards.find((card) => !card.answered) ?? null;
}

export function progress(state: StudyState): { done: number; total: number } {
  const done = state.cards.filter((card) => card.answered).length;
  return { done, total: state.cards.length };
}

/** End-screen tallies: answers, share remembered, words introduced. */
export function summary(state: StudyState) {
  const rated = state.answered.filter((a) => a.rating !== null);
  const remembered = rated.filter((a) => a.rating !== "again").length;
  const newWordIds = [
    ...new Set(
      state.answered.filter((a) => a.prompt === "intro").map((a) => a.wordId)
    ),
  ];
  return {
    answered: state.answered.length,
    newWords: newWordIds.flatMap((id) => {
      const word = state.words[id];
      return word ? [word] : [];
    }),
    rememberedShare: rated.length > 0 ? remembered / rated.length : null,
  };
}

const STAGE_ORDER: Record<AnswerResult["stage"], number> = {
  growing: 2,
  learning: 1,
  new: 0,
  rooted: 4,
  solid: 3,
};

export interface Landing {
  word: CardWord;
  stage: AnswerResult["stage"];
  /** Which way the round moved it; new words count as arriving, not up. */
  moved: "up" | "down" | "same" | "arrived";
}

/**
 * Where each word in the round ended up (the round's end, "Where your words
 * landed"): its stage after its last answer, compared with before its first.
 */
export function landings(state: StudyState): Landing[] {
  const first = new Map<number, AnsweredCard>();
  const last = new Map<number, AnsweredCard>();
  for (const answer of state.answered) {
    if (!first.has(answer.wordId)) {
      first.set(answer.wordId, answer);
    }
    last.set(answer.wordId, answer);
  }
  const result: Landing[] = [];
  for (const [wordId, end] of last) {
    const word = state.words[wordId];
    const start = first.get(wordId);
    if (!word || !start) {
      continue;
    }
    const from = STAGE_ORDER[start.previousStage];
    const to = STAGE_ORDER[end.stage];
    let moved: Landing["moved"] = "same";
    if (start.previousStage === "new") {
      moved = "arrived";
    } else if (to > from) {
      moved = "up";
    } else if (to < from) {
      moved = "down";
    }
    result.push({ moved, stage: end.stage, word });
  }
  return result;
}

function fromSession(state: StudyState, session: SessionView): StudyState {
  let status: StudyState["status"] = "studying";
  if (session.status === "expired") {
    status = "expired";
  } else if (session.status === "completed") {
    status = "complete";
  }
  return {
    ...state,
    cards: [...session.cards].toSorted(bySortKey),
    sessionId: session.id,
    status,
    words: Object.fromEntries(session.words.map((word) => [word.id, word])),
  };
}

function submitted(state: StudyState, answer: CardAnswer): StudyState {
  const card = currentCard(state);
  if (!card || state.pending || state.feedback) {
    return state;
  }
  return {
    ...state,
    pending: {
      answer,
      attempt: state.attempts[card.seq] ?? 0,
      seq: card.seq,
    },
    save: "saving",
  };
}

function saved(
  state: StudyState,
  action: Extract<StudyAction, { type: "saved" }>
): StudyState {
  const { answer, result, seq } = action;
  const cards = state.cards.map((card) =>
    card.seq === seq ? { ...card, answered: true } : card
  );
  if (result.addedCard && !cards.some((c) => c.seq === result.addedCard?.seq)) {
    cards.push(result.addedCard);
    cards.sort(bySortKey);
  }
  const card = state.cards.find((c) => c.seq === seq);
  const answered = state.answered.some((a) => a.seq === seq)
    ? state.answered
    : [
        ...state.answered,
        {
          introChoice: answer.prompt === "intro" ? answer.choice : null,
          previousStage: result.previousStage,
          prompt: card?.prompt ?? answer.prompt,
          rating: result.rating,
          seq,
          stage: result.stage,
          wordId: card?.wordId ?? 0,
        },
      ];
  const canUndo = result.attempt === 0;
  const graded =
    answer.prompt === "check" ||
    answer.prompt === "listen" ||
    answer.prompt === "type";
  return {
    ...state,
    answered,
    cards,
    feedback: graded
      ? {
          choice: answer.prompt === "type" ? null : answer.choice,
          result,
          seq,
          typed: answer.prompt === "type" ? answer.typed : null,
        }
      : null,
    pending: null,
    revealed: false,
    save: "idle",
    status: result.completed && !graded ? "complete" : state.status,
    undo: canUndo ? { at: action.at, seq } : null,
  };
}

export function studyReducer(
  state: StudyState,
  action: StudyAction
): StudyState {
  switch (action.type) {
    case "loaded": {
      return {
        ...fromSession(state, action.session),
        error: null,
        problem: null,
      };
    }
    case "reveal": {
      return { ...state, revealed: true };
    }
    case "submit": {
      return submitted(state, action.answer);
    }
    case "retrying": {
      return state.pending ? { ...state, save: "retrying" } : state;
    }
    case "saved": {
      return saved(state, action);
    }
    case "advance": {
      if (!state.feedback) {
        return state;
      }
      const done = state.cards.every((card) => card.answered);
      return {
        ...state,
        feedback: null,
        revealed: false,
        status: done ? "complete" : state.status,
      };
    }
    case "undone": {
      const next = fromSession(state, action.session);
      return {
        ...next,
        answered: state.answered.filter((a) => a.seq !== action.seq),
        attempts: { ...state.attempts, [action.seq]: 1 },
        feedback: null,
        pending: null,
        revealed: false,
        save: "idle",
        undo: null,
      };
    }
    case "setAside": {
      // The word left the round: its cards are gone, so is undo on them.
      return {
        ...fromSession(state, action.session),
        feedback: null,
        revealed: false,
        undo: null,
      };
    }
    case "expired": {
      return { ...state, pending: null, save: "idle", status: "expired" };
    }
    case "failed": {
      return {
        ...state,
        error: action.error,
        pending: null,
        problem: action.problem,
        save: "idle",
        status: "error",
      };
    }
    case "restart": {
      return { ...state, error: null, problem: null, status: "loading" };
    }
    default: {
      return state;
    }
  }
}
