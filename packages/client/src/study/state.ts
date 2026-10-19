import { gradeTyped } from "@rooted-ru/content";

import type {
  AnswerResult,
  CardAnswer,
  CardWord,
  SessionView,
  StudyCard,
} from "../api";
import type { LoadProblem } from "../online";

// Session state shared by web and native (plan §3): what card is up, whether
// it's revealed, the answers being saved, check feedback, undo and the
// tallies for the end screen. A pure reducer, so both clients behave the same
// and it can be tested without React.
//
// Answers don't wait for the server where they don't have to. A Check,
// Listen or Type card is graded on the device, so its result shows at once;
// a Recall or Intro card moves straight on to the next card while the answer
// saves behind it. The round waits only where the server decides what comes
// next: "I know this" is checked straight away, a round's last card can bring
// a repeat or the end, and moving on from feedback waits for that answer.

export type SaveStatus = "idle" | "saving" | "retrying";

export interface PendingAnswer {
  seq: number;
  attempt: number;
  answer: CardAnswer;
}

/** What a Check, Listen or Type card shows once answered. */
export type Graded = Pick<AnswerResult, "correct" | "correctOption" | "typed">;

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
  /**
   * The current card's answer while the round waits for its result; the
   * card takes no other answer meanwhile.
   */
  pending: PendingAnswer | null;
  /** Answers on their way to the server, oldest first. */
  saving: PendingAnswer[];
  save: SaveStatus;
  /**
   * The result of a Check, Listen or Type card, shown until the learner
   * moves on: the option picked, or the answer typed.
   */
  feedback: {
    seq: number;
    choice: number | null;
    typed: string | null;
    result: Graded;
    /** Moving on was asked for before this answer was saved. */
    waiting: boolean;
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
  saving: [],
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

type GradedAnswer = Extract<
  CardAnswer,
  { prompt: "check" | "listen" | "type" }
>;

const isGraded = (answer: CardAnswer): answer is GradedAnswer =>
  answer.prompt === "check" ||
  answer.prompt === "listen" ||
  answer.prompt === "type";

const gradedOf = (result: AnswerResult): Graded => ({
  correct: result.correct,
  correctOption: result.correctOption,
  typed: result.typed,
});

const feedbackFor = (
  seq: number,
  answer: GradedAnswer,
  result: Graded
): NonNullable<StudyState["feedback"]> => ({
  choice: answer.prompt === "type" ? null : answer.choice,
  result,
  seq,
  typed: answer.prompt === "type" ? answer.typed : null,
  waiting: false,
});

/**
 * The result of a Check, Listen or Type answer, worked out the way the
 * server does it, or null when the card doesn't carry what that needs.
 */
export function gradeLocally(
  card: StudyCard,
  word: CardWord | undefined,
  answer: CardAnswer
): Graded | null {
  switch (answer.prompt) {
    case "check":
    case "listen": {
      const right = card.correctOption ?? null;
      return right === null
        ? null
        : {
            correct: answer.choice === right,
            correctOption: right,
            typed: null,
          };
    }
    case "type": {
      return word && card.forms
        ? {
            correct: null,
            correctOption: null,
            typed: gradeTyped(answer.typed, word.lemma, card.forms),
          }
        : null;
    }
    default: {
      return null;
    }
  }
}

/**
 * Whether a Recall or Intro answer can show the next card before it's
 * saved: only when the server can't put a card in front of that one. A
 * repeat lands three or four cards on, except after "I know this", whose
 * check comes next, and after a round's last card. One answer at a time
 * goes ahead of the server.
 */
const movesOnAtOnce = (
  state: StudyState,
  card: StudyCard,
  answer: CardAnswer
) =>
  state.saving.length === 0 &&
  !(answer.prompt === "intro" && answer.choice === "know") &&
  state.cards.some((c) => !c.answered && c.seq !== card.seq);

function submitted(state: StudyState, answer: CardAnswer): StudyState {
  const card = currentCard(state);
  if (!card || state.pending || state.feedback) {
    return state;
  }
  const entry: PendingAnswer = {
    answer,
    attempt: state.attempts[card.seq] ?? 0,
    seq: card.seq,
  };
  // The latest answer is this one now, and it isn't saved yet.
  const next: StudyState = {
    ...state,
    save: "saving",
    saving: [...state.saving, entry],
    undo: null,
  };
  if (isGraded(answer)) {
    const local = gradeLocally(card, state.words[card.wordId], answer);
    return local
      ? { ...next, feedback: feedbackFor(card.seq, answer, local) }
      : { ...next, pending: entry };
  }
  if (!movesOnAtOnce(state, card, answer)) {
    return { ...next, pending: entry };
  }
  return {
    ...next,
    cards: state.cards.map((c) =>
      c.seq === card.seq ? { ...c, answered: true } : c
    ),
    revealed: false,
  };
}

type Saved = Extract<StudyAction, { type: "saved" }>;

/** The round's cards with this one answered and any repeat slotted in. */
function cardsAfter(state: StudyState, { result, seq }: Saved): StudyCard[] {
  const cards = state.cards.map((card) =>
    card.seq === seq ? { ...card, answered: true } : card
  );
  const added = result.addedCard;
  if (added && !cards.some((c) => c.seq === added.seq)) {
    cards.push(added);
    cards.sort(bySortKey);
  }
  return cards;
}

function answeredAfter(
  state: StudyState,
  { answer, result, seq }: Saved
): AnsweredCard[] {
  if (state.answered.some((a) => a.seq === seq)) {
    return state.answered;
  }
  const card = state.cards.find((c) => c.seq === seq);
  return [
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
}

/**
 * Feedback once the server has graded: its copy of a result shown here, a
 * result the card waited for, or nothing when moving on was waiting.
 */
function feedbackAfter(
  state: StudyState,
  { answer, result, seq }: Saved
): StudyState["feedback"] {
  const shown = state.feedback?.seq === seq ? state.feedback : null;
  if (shown) {
    return shown.waiting ? null : { ...shown, result: gradedOf(result) };
  }
  if (state.pending?.seq === seq && isGraded(answer)) {
    return feedbackFor(seq, answer, gradedOf(result));
  }
  return state.feedback;
}

function saved(state: StudyState, action: Saved): StudyState {
  const { result, seq } = action;
  const saving = state.saving.filter((p) => p.seq !== seq);
  const settled = saving.length === 0;
  const feedback = feedbackAfter(state, action);
  // The card was held for this result, or its feedback was waiting on it.
  const waited = state.pending?.seq === seq;
  const movedOn = waited || (state.feedback?.seq === seq && feedback === null);
  const complete = result.completed && feedback === null && settled;
  return {
    ...state,
    answered: answeredAfter(state, action),
    cards: cardsAfter(state, action),
    feedback,
    pending: waited ? null : state.pending,
    revealed: movedOn ? false : state.revealed,
    save: settled ? "idle" : state.save,
    saving,
    status: complete ? "complete" : state.status,
    // Undo is for the latest answer, once it's saved.
    undo: result.attempt === 0 && settled ? { at: action.at, seq } : state.undo,
  };
}

export function studyReducer(
  state: StudyState,
  action: StudyAction
): StudyState {
  switch (action.type) {
    case "loaded": {
      // The server's round, as it is: answers still on their way were
      // dropped with the reload.
      return {
        ...fromSession(state, action.session),
        error: null,
        feedback: null,
        pending: null,
        problem: null,
        save: "idle",
        saving: [],
      };
    }
    case "reveal": {
      return { ...state, revealed: true };
    }
    case "submit": {
      return submitted(state, action.answer);
    }
    case "retrying": {
      return state.saving.length > 0 ? { ...state, save: "retrying" } : state;
    }
    case "saved": {
      return saved(state, action);
    }
    case "advance": {
      const { feedback } = state;
      if (!feedback) {
        return state;
      }
      // Its answer could still bring a card that goes next.
      if (state.saving.some((p) => p.seq === feedback.seq)) {
        return { ...state, feedback: { ...feedback, waiting: true } };
      }
      const done =
        state.cards.every((card) => card.answered) && state.saving.length === 0;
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
        saving: [],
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
      return {
        ...state,
        pending: null,
        save: "idle",
        saving: [],
        status: "expired",
      };
    }
    case "failed": {
      return {
        ...state,
        error: action.error,
        pending: null,
        problem: action.problem,
        save: "idle",
        saving: [],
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
