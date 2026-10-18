import type { EngineConfig, SessionLength } from "./config";
import { predictRecall } from "./fsrs";
import type { WordState } from "./fsrs";
import { frontierRank } from "./level";
import type { LevelEstimate } from "./level";
import type { RepeatInSession } from "./review";
import { deriveStage } from "./stage";

const DAY_MS = 86_400_000;

/** A studied word that may be due. */
export interface DueWord {
  wordId: string;
  state: WordState;
  /**
   * Keys shared by words that are easy to confuse (similar spelling, a shared
   * root). Cards sharing any key are kept apart.
   */
  confusableKeys?: readonly string[];
}

/** A word the learner has never answered. */
export interface NewCandidate {
  wordId: string;
  frequencyRank: number;
  confusableKeys?: readonly string[];
  /**
   * Explicitly queued by the learner ("Study this word", an Explore set).
   * Queued words come first, in the order given, before level-based picks.
   */
  queued?: boolean;
}

/** Optional card types the learner turned on (product spec §4.2, v1). */
export interface CardVariants {
  /** Type cards for words at Growing or above. */
  type: boolean;
  /** Listen cards for words at Solid or above. */
  listen: boolean;
}

export interface SessionConstraints {
  length: SessionLength;
  /** Share of recent rated answers that were remembered, or null if too few. */
  recentRecall: number | null;
  /** Off when missing. */
  variants?: CardVariants;
}

export interface BuildSessionInput {
  now: Date;
  /** Studied words. Only those due by `now` (plus learn-ahead) are used. */
  dueStates: readonly DueWord[];
  candidates: readonly NewCandidate[];
  levelEstimate: LevelEstimate | null;
  constraints: SessionConstraints;
  config: EngineConfig;
}

export type SessionCardPrompt =
  | "intro"
  | "check"
  | "recall"
  | "type"
  | "listen";

export interface SessionCard {
  wordId: string;
  prompt: SessionCardPrompt;
  /** Why the card is in the session. Repeats added later use "repeat". */
  source: "due" | "new";
}

export interface SessionComposition {
  /** Review-phase words, shown as Recall, Type or Listen cards. */
  reviews: number;
  /** Learning-phase words, shown as Check cards. */
  learning: number;
  newWords: number;
  newWordCap: number;
  /** Initial cards plus one reserved follow-up Check per new word. */
  plannedCards: number;
  /** Extra in-session repeats allowed on top of `plannedCards`. */
  repeatBudget: number;
  estimatedMinutes: number;
  /** Every word due now, including those this round has no room for. */
  dueWaiting: number;
}

export interface BuiltSession {
  cards: SessionCard[];
  composition: SessionComposition;
}

const MINUTE_MS = 60_000;

/**
 * New words per session, paced by how the learner is doing (product spec
 * §6.1): fewer when recent recall drops, more when it is high.
 */
export const newWordCap = (
  recentRecall: number | null,
  config: EngineConfig
): number => {
  const cap = config.session.newWordCap;
  if (recentRecall === null) {
    return cap.base;
  }
  if (recentRecall < cap.lowRecall) {
    return cap.min;
  }
  if (recentRecall > cap.highRecall) {
    return cap.max;
  }
  return cap.base;
};

/** Extra cards a session of this length may add for in-session repeats. */
export const repeatBudget = (
  length: SessionLength,
  config: EngineConfig
): number =>
  Math.round(config.session.lengths[length] * config.session.repeatAllowance);

/**
 * Whether a repeat returned by `reviewWord` should be added to the session.
 * Planned follow-ups always are; others only while the budget lasts.
 */
export const shouldRepeat = (
  repeat: RepeatInSession,
  repeatsUsed: number,
  budget: number
): boolean => repeat.planned || repeatsUsed < budget;

const isDue = (state: WordState, now: Date, config: EngineConfig): boolean => {
  const learnAhead =
    state.phase === "review" ? 0 : config.session.learnAheadMinutes * MINUTE_MS;
  return state.due.getTime() <= now.getTime() + learnAhead;
};

/** Distance from the learner's frontier; words just beyond it come first. */
const levelDistance = (
  rank: number,
  frontier: number,
  config: EngineConfig
): number =>
  rank >= frontier
    ? Math.log(rank / frontier)
    : Math.log(frontier / rank) * config.level.belowFrontierPenalty;

const sharesKey = (
  a: readonly string[] | undefined,
  b: readonly string[] | undefined
): boolean => {
  if (!(a?.length && b?.length)) {
    return false;
  }
  return a.some((key) => b.includes(key));
};

const pickNewWords = (
  input: BuildSessionInput,
  excluded: ReadonlySet<string>,
  count: number
): NewCandidate[] => {
  if (count <= 0) {
    return [];
  }
  const { candidates, config, levelEstimate } = input;
  const frontier = levelEstimate
    ? frontierRank(levelEstimate)
    : config.level.startingFrontier.none;

  const seen = new Set(excluded);
  const queued: NewCandidate[] = [];
  const rest: NewCandidate[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.wordId)) {
      continue;
    }
    seen.add(candidate.wordId);
    (candidate.queued ? queued : rest).push(candidate);
  }
  rest.sort(
    (a, b) =>
      levelDistance(a.frequencyRank, frontier, config) -
        levelDistance(b.frequencyRank, frontier, config) ||
      a.frequencyRank - b.frequencyRank ||
      a.wordId.localeCompare(b.wordId)
  );

  const picked: NewCandidate[] = queued.slice(0, count);
  for (const candidate of rest) {
    if (picked.length >= count) {
      break;
    }
    // Two easily confused words are never introduced in the same session.
    if (
      picked.some((p) => sharesKey(p.confusableKeys, candidate.confusableKeys))
    ) {
      continue;
    }
    picked.push(candidate);
  }
  return picked;
};

interface Draft extends SessionCard {
  keys: readonly string[] | undefined;
}

/** Spreads intros evenly through the due cards so their checks fit after them. */
const interleave = (due: Draft[], intros: Draft[]): Draft[] => {
  const total = due.length + intros.length;
  const slots = new Set(
    intros.map((_, k) =>
      Math.floor(((2 * k + 1) * total) / (2 * intros.length))
    )
  );
  const introQueue = [...intros];
  const dueQueue = [...due];
  const out: Draft[] = [];
  for (let pos = 0; pos < total; pos += 1) {
    const next = slots.has(pos) ? introQueue.shift() : dueQueue.shift();
    if (next) {
      out.push(next);
    }
  }
  return out;
};

/** Keeps cards that share a confusable key at least `gap` cards apart where possible. */
const spaceConfusables = (cards: Draft[], gap: number): Draft[] => {
  const pending = [...cards];
  const out: Draft[] = [];
  while (pending.length > 0) {
    const recent = out.slice(-gap);
    let index = pending.findIndex(
      (card) => !recent.some((r) => sharesKey(r.keys, card.keys))
    );
    if (index === -1) {
      index = 0;
    }
    const [card] = pending.splice(index, 1);
    if (card) {
      out.push(card);
    }
  }
  return out;
};

/**
 * The prompts a review-phase word can be shown with, in turn: Recall always,
 * Type from Growing and Listen from Solid when the learner turned them on.
 * Rotating through them keeps every kind in each round without randomness.
 */
const reviewPrompts = (
  state: WordState,
  variants: CardVariants | undefined,
  config: EngineConfig
): SessionCardPrompt[] => {
  const prompts: SessionCardPrompt[] = ["recall"];
  if (!variants) {
    return prompts;
  }
  const stage = deriveStage(state, config);
  if (variants.type) {
    prompts.push("type");
  }
  if (variants.listen && (stage === "solid" || stage === "rooted")) {
    prompts.push("listen");
  }
  return prompts;
};

/**
 * Builds the cards for one session (product spec §6.1):
 * 1. Review-phase words that are due, lowest predicted recall first.
 * 2. Learning-phase words due for a Check.
 * 3. New words near the learner's level, up to the paced cap.
 *
 * Each new word reserves two slots: its Intro and the Check that follows it.
 */
export const buildSession = (input: BuildSessionInput): BuiltSession => {
  const { config, constraints, now } = input;
  const length = config.session.lengths[constraints.length];

  const seen = new Set<string>();
  const due: { word: DueWord; recall: number }[] = [];
  for (const word of input.dueStates) {
    if (seen.has(word.wordId)) {
      continue;
    }
    seen.add(word.wordId);
    if (isDue(word.state, now, config)) {
      due.push({ recall: predictRecall(word.state, now, config), word });
    }
  }
  // Lowest predicted recall first, learning words included: a word just
  // forgotten is as urgent as an overdue review. Words left waiting too
  // long go first, oldest first, so none waits indefinitely.
  const waitedSince = now.getTime() - config.session.maxWaitDays * DAY_MS;
  const waited = (d: (typeof due)[number]) =>
    d.word.state.due.getTime() <= waitedSince;
  const byPriority = (a: (typeof due)[number], b: (typeof due)[number]) =>
    Number(waited(b)) - Number(waited(a)) ||
    (waited(a) ? a.word.state.due.getTime() - b.word.state.due.getTime() : 0) ||
    a.recall - b.recall ||
    a.word.wordId.localeCompare(b.word.wordId);

  let variantTurn = 0;
  const dueCards: Draft[] = due
    .toSorted(byPriority)
    .slice(0, length)
    .map(({ word }) => {
      let prompt: SessionCardPrompt = "check";
      if (word.state.phase === "review") {
        const options = reviewPrompts(word.state, constraints.variants, config);
        prompt = options[variantTurn % options.length] ?? "recall";
        variantTurn += 1;
      }
      return {
        keys: word.confusableKeys,
        prompt,
        source: "due",
        wordId: word.wordId,
      };
    });

  const cap = newWordCap(constraints.recentRecall, config);
  const newCount = Math.min(cap, Math.floor((length - dueCards.length) / 2));
  // Every studied word is excluded, due or not: new means never answered.
  const newWords = pickNewWords(input, seen, newCount);
  const intros: Draft[] = newWords.map((c) => ({
    keys: c.confusableKeys,
    prompt: "intro",
    source: "new",
    wordId: c.wordId,
  }));

  const ordered = spaceConfusables(
    interleave(dueCards, intros),
    config.session.confusableGap
  );
  const cards: SessionCard[] = ordered.map(({ prompt, source, wordId }) => ({
    prompt,
    source,
    wordId,
  }));

  const reviewCount = dueCards.filter((c) => c.prompt !== "check").length;
  const plannedCards = cards.length + newWords.length;
  return {
    cards,
    composition: {
      dueWaiting: due.length,
      estimatedMinutes: Math.max(
        1,
        Math.round((plannedCards * config.session.secondsPerCard) / 60)
      ),
      learning: dueCards.length - reviewCount,
      newWordCap: cap,
      newWords: newWords.length,
      plannedCards,
      repeatBudget: repeatBudget(constraints.length, config),
      reviews: reviewCount,
    },
  };
};
