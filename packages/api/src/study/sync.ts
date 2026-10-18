import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import { studySession, studySessionCard } from "@rooted-ru/db/schema/study";
import type { CARD_PROMPTS, CARD_SOURCES } from "@rooted-ru/db/schema/study";
import { and, eq, inArray } from "drizzle-orm";

import { answerCard } from "./answer";
import type { CardAnswer } from "./answer";
import { isUniqueViolation } from "./errors";
import { OPTION_COUNT } from "./options";
import { approvedWord, chunks } from "./plan";
import { configFor, defaultProfile, loadProfile } from "./state";
import { endOfLocalDay, localDate } from "./time";

// Offline rounds, synced (plan step 10). A device without a connection
// builds a round with the same engine, grades it and keeps the answers.
// Back online it sends the round here, and the server replays it through
// the live answer path at the times the answers were given: it recomputes
// every word's state itself and stays the authority. Rules:
//
// - A device clock that's off is corrected by how far off it is at sync
//   time. Answer times then count between the round's start and now, in
//   order, so a clock that ran ahead can't push reviews into the future.
// - An answer older than the word's last review (another device moved on
//   first) is logged and rated, but leaves the schedule alone.
// - Sync never needs Premium: a round studied while it lasted still counts.
// - A round is sent with a client id, so a retried sync changes nothing.

const DAY_MS = 86_400_000;
/** Rounds older than this aren't taken: the schedule has moved on. */
export const MAX_OFFLINE_DAYS = 30;
const MAX_OFFLINE_MS = MAX_OFFLINE_DAYS * DAY_MS;
/** Clock differences below this are network delay, not a wrong clock. */
const SKEW_MS = 2 * 60_000;
/** Columns per study_session_card insert row, for chunking under D1's limit. */
const CARD_COLUMNS = 10;

type Prompt = (typeof CARD_PROMPTS)[number];
type Source = (typeof CARD_SOURCES)[number];

export interface OfflineCard {
  seq: number;
  wordId: number;
  prompt: Prompt;
  source: Source;
  sortKey: number;
  /** Check and Listen cards: the option word ids, in display order. */
  options?: number[] | null;
  claimedKnown?: boolean;
  /** Repeats: the card that added this one. */
  addedBy?: number | null;
  planned?: boolean;
}

export interface OfflineAnswer {
  seq: number;
  answer: CardAnswer;
  answeredAt: Date;
  durationMs?: number;
}

export interface OfflineRound {
  sessionId: string;
  timeZone: string;
  startedAt: Date;
  cards: OfflineCard[];
  answers: OfflineAnswer[];
}

export interface SyncedRound {
  sessionId: string;
  /** Completed, left part way, or not taken at all. */
  status: "completed" | "left" | "refused";
  applied: number;
  skipped: { seq: number; reason: string }[];
}

const isOptionPrompt = (prompt: Prompt) =>
  prompt === "check" || prompt === "listen";

/** Whether a card is one the device could have built. */
function wellFormed(card: OfflineCard, bySeq: Map<number, OfflineCard>) {
  if (isOptionPrompt(card.prompt)) {
    const options = card.options ?? [];
    const once = options.filter((id) => id === card.wordId).length === 1;
    if (!(once && options.length >= 2 && options.length <= OPTION_COUNT)) {
      return false;
    }
    if (new Set(options).size !== options.length) {
      return false;
    }
  } else if (card.options?.length) {
    return false;
  }
  if (card.source === "repeat") {
    const parent = card.addedBy ? bySeq.get(card.addedBy) : undefined;
    return (
      parent !== undefined &&
      parent.wordId === card.wordId &&
      parent.sortKey < card.sortKey
    );
  }
  return !card.addedBy;
}

/** Of the round's cards, those whose words learners may see. */
async function availableCards(
  db: Database,
  cards: OfflineCard[]
): Promise<OfflineCard[]> {
  const ids = [
    ...new Set(cards.flatMap((card) => [card.wordId, ...(card.options ?? [])])),
  ];
  const parts = await Promise.all(
    chunks(ids).map((part) =>
      db
        .select({ id: word.id })
        .from(word)
        .where(and(inArray(word.id, part), approvedWord))
    )
  );
  const approved = new Set(parts.flat().map((row) => row.id));
  const bySeq = new Map(cards.map((card) => [card.seq, card]));
  return cards.filter(
    (card) =>
      approved.has(card.wordId) &&
      (card.options ?? []).every((id) => approved.has(id)) &&
      wellFormed(card, bySeq)
  );
}

/**
 * Creates the round on the server, not running: it happened elsewhere. A
 * round synced before, part way, only gains the cards added since.
 */
async function saveRound(
  db: Database,
  userId: string,
  round: OfflineRound,
  cards: OfflineCard[],
  { exists, startedAt }: { exists: boolean; startedAt: Date }
) {
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const repeats = cards.filter((card) => card.source === "repeat");
  const session = {
    createdAt: startedAt,
    engineVersion: configFor(profile).version,
    expiresAt: endOfLocalDay(startedAt, round.timeZone),
    id: round.sessionId,
    length: profile.sessionLength,
    localDate: localDate(startedAt, round.timeZone),
    plannedCards: cards.length - repeats.length,
    repeatBudget: repeats.filter((card) => !card.planned).length,
    repeatsUsed: repeats.filter((card) => !card.planned).length,
    // Never "active": a synced round mustn't stand in for today's live one.
    // Answers still land while their time is before its end of day, and the
    // last one completes it.
    status: "expired" as const,
    userId,
  };
  const rows = cards.map((card) => ({
    addedBy: card.addedBy ?? null,
    claimedKnown: card.claimedKnown ?? false,
    options: isOptionPrompt(card.prompt) ? (card.options ?? null) : null,
    planned: card.planned ?? false,
    prompt: card.prompt,
    seq: card.seq,
    sessionId: round.sessionId,
    sortKey: card.sortKey,
    source: card.source,
    wordId: card.wordId,
  }));
  const inserts = chunks(rows, Math.floor(90 / CARD_COLUMNS)).map((part) =>
    db.insert(studySessionCard).values(part).onConflictDoNothing()
  );
  try {
    if (exists) {
      const [first, ...rest] = inserts;
      if (first) {
        await db.batch([first, ...rest]);
      }
      return;
    }
    await db.batch([db.insert(studySession).values(session), ...inserts]);
  } catch (error) {
    // A sync retried while the first was still writing.
    if (!isUniqueViolation(error, "study_session")) {
      throw error;
    }
  }
}

const reasonOf = (error: unknown) =>
  error instanceof ORPCError ? error.message || error.code : null;

/** Replays the round's answers in card order; stops at the first refused. */
async function replayAnswers(
  db: Database,
  userId: string,
  round: OfflineRound,
  cards: OfflineCard[],
  now: Date
): Promise<Omit<SyncedRound, "sessionId">> {
  const answers = new Map(round.answers.map((answer) => [answer.seq, answer]));
  const skipped: SyncedRound["skipped"] = [];
  let applied = 0;
  let completed = false;
  for (const card of cards.toSorted((a, b) => a.sortKey - b.sortKey)) {
    const answer = answers.get(card.seq);
    if (!answer) {
      // The learner left the round here.
      break;
    }
    try {
      // oxlint-disable-next-line no-await-in-loop -- answers apply in order
      const result = await answerCard(
        db,
        userId,
        {
          answer: answer.answer,
          answeredAt: answer.answeredAt,
          attempt: 0,
          durationMs: answer.durationMs,
          seq: card.seq,
          sessionId: round.sessionId,
        },
        now,
        { givenRepeats: true, maxLagMs: MAX_OFFLINE_MS }
      );
      applied += 1;
      ({ completed } = result);
    } catch (error) {
      const reason = reasonOf(error);
      if (!reason) {
        throw error;
      }
      skipped.push({ reason, seq: card.seq });
      break;
    }
  }
  const sent = new Set(cards.map((card) => card.seq));
  for (const answer of round.answers) {
    if (!sent.has(answer.seq)) {
      skipped.push({ reason: "word-unavailable", seq: answer.seq });
    }
  }
  return { applied, skipped, status: completed ? "completed" : "left" };
}

/** The round on the server's clock. */
function shifted(round: OfflineRound, skewMs: number): OfflineRound {
  if (Math.abs(skewMs) < SKEW_MS) {
    return round;
  }
  const shift = (date: Date) => new Date(date.getTime() + skewMs);
  return {
    ...round,
    answers: round.answers.map((answer) => ({
      ...answer,
      answeredAt: shift(answer.answeredAt),
    })),
    startedAt: shift(round.startedAt),
  };
}

async function syncRound(
  db: Database,
  userId: string,
  round: OfflineRound,
  now: Date
): Promise<SyncedRound> {
  const refused = (reason: string): SyncedRound => ({
    applied: 0,
    sessionId: round.sessionId,
    skipped: [{ reason, seq: 0 }],
    status: "refused",
  });
  // A start in the future is a fast clock: it started no later than now.
  const startedAt = new Date(
    Math.min(round.startedAt.getTime(), now.getTime())
  );
  if (startedAt.getTime() < now.getTime() - MAX_OFFLINE_MS) {
    return refused("too-old");
  }
  if (
    new Set(round.cards.map((card) => card.seq)).size !== round.cards.length
  ) {
    return refused("bad-round");
  }
  const [existing] = await db
    .select({ userId: studySession.userId })
    .from(studySession)
    .where(eq(studySession.id, round.sessionId))
    .limit(1);
  if (existing && existing.userId !== userId) {
    return refused("session-closed");
  }
  const cards = await availableCards(db, round.cards);
  if (cards.length === 0) {
    return refused("nothing-to-study");
  }
  await saveRound(db, userId, round, cards, {
    exists: existing !== undefined,
    startedAt,
  });
  return {
    sessionId: round.sessionId,
    ...(await replayAnswers(db, userId, round, cards, now)),
  };
}

/**
 * Takes the device's offline rounds, oldest first, and replays each. Safe
 * to retry: answers already taken come back as they were saved.
 * `deviceNow` is the device's clock when it sent them.
 */
export async function syncRounds(
  db: Database,
  userId: string,
  input: { rounds: OfflineRound[]; deviceNow?: Date },
  now: Date
): Promise<SyncedRound[]> {
  const skewMs = input.deviceNow
    ? now.getTime() - input.deviceNow.getTime()
    : 0;
  const rounds = input.rounds.map((round) => shifted(round, skewMs));
  const out: SyncedRound[] = [];
  for (const round of rounds.toSorted(
    (a, b) => a.startedAt.getTime() - b.startedAt.getTime()
  )) {
    // oxlint-disable-next-line no-await-in-loop -- rounds apply in order
    out.push(await syncRound(db, userId, round, now));
  }
  return out;
}
