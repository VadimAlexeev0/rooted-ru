import type { Database } from "@rooted-ru/db";
import { collection, collectionWord, word } from "@rooted-ru/db/schema/content";
import {
  savedWord,
  studyQueue,
  userWordState,
  wordPause,
} from "@rooted-ru/db/schema/study";
import { deriveStage } from "@rooted-ru/study-engine";
import type { Stage } from "@rooted-ru/study-engine";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  max,
  or,
  sql,
} from "drizzle-orm";

import { wordCefr } from "../ai/applied";
import { glossOf } from "../gloss";
import { notFound } from "./errors";
import { approvedWord, chunks } from "./plan";
import { configFor, defaultProfile, loadProfile, toWordState } from "./state";

// The learner's side of the Words tab (product spec §7.6): stage dots on any
// list of words, saved words, and pulling an Explore set into study.

export interface WordMarks {
  stage: Stage;
  saved: boolean;
  queued: boolean;
}

/** Stage, saved and queued for each word id, for the signed-in learner. */
export async function marksFor(
  db: Database,
  userId: string,
  wordIds: readonly number[]
): Promise<Map<number, WordMarks>> {
  const marks = new Map<number, WordMarks>();
  for (const id of wordIds) {
    marks.set(id, { queued: false, saved: false, stage: "new" });
  }
  if (wordIds.length === 0) {
    return marks;
  }
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const config = configFor(profile);
  const results = await Promise.all(
    chunks([...new Set(wordIds)]).map((part) =>
      Promise.all([
        db
          .select()
          .from(userWordState)
          .where(
            and(
              eq(userWordState.userId, userId),
              inArray(userWordState.wordId, part)
            )
          ),
        db
          .select({ wordId: savedWord.wordId })
          .from(savedWord)
          .where(
            and(eq(savedWord.userId, userId), inArray(savedWord.wordId, part))
          ),
        db
          .select({ wordId: studyQueue.wordId })
          .from(studyQueue)
          .where(
            and(eq(studyQueue.userId, userId), inArray(studyQueue.wordId, part))
          ),
      ])
    )
  );
  for (const [states, saved, queued] of results) {
    for (const row of states) {
      const mark = marks.get(row.wordId);
      if (mark) {
        mark.stage = deriveStage(toWordState(row), config);
      }
    }
    for (const row of saved) {
      const mark = marks.get(row.wordId);
      if (mark) {
        mark.saved = true;
      }
    }
    for (const row of queued) {
      const mark = marks.get(row.wordId);
      if (mark) {
        mark.queued = true;
      }
    }
  }
  return marks;
}

/** Adds the learner's marks to each item of a word list. */
export async function withMarks<T extends { id: number }>(
  db: Database,
  userId: string,
  items: readonly T[]
): Promise<(T & WordMarks)[]> {
  const marks = await marksFor(
    db,
    userId,
    items.map((item) => item.id)
  );
  return items.map((item) => ({
    ...item,
    ...(marks.get(item.id) ?? { queued: false, saved: false, stage: "new" }),
  }));
}

export async function setSaved(
  db: Database,
  userId: string,
  wordId: number,
  saved: boolean
): Promise<{ saved: boolean }> {
  if (!saved) {
    await db
      .delete(savedWord)
      .where(and(eq(savedWord.userId, userId), eq(savedWord.wordId, wordId)));
    return { saved: false };
  }
  const [found] = await db
    .select({ id: word.id })
    .from(word)
    .where(and(eq(word.id, wordId), approvedWord))
    .limit(1);
  if (!found) {
    throw notFound();
  }
  await db.insert(savedWord).values({ userId, wordId }).onConflictDoNothing();
  return { saved: true };
}

const STAGE_ORDER: Record<Stage, number> = {
  growing: 2,
  learning: 1,
  new: 0,
  rooted: 4,
  solid: 3,
};

/** Saved words, newest first or by stage (least known first). */
export async function listSaved(
  db: Database,
  userId: string,
  sort: "recent" | "stage"
) {
  const rows = await db
    .select({
      gloss: glossOf(word),
      id: word.id,
      lemma: word.lemma,
      pos: word.pos,
      savedAt: savedWord.createdAt,
      slug: word.slug,
    })
    .from(savedWord)
    .innerJoin(word, and(eq(word.id, savedWord.wordId), approvedWord))
    .where(eq(savedWord.userId, userId))
    .orderBy(desc(savedWord.createdAt), asc(word.id));
  const items = await withMarks(db, userId, rows);
  return sort === "stage"
    ? items.toSorted((a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage])
    : items;
}

/** Words the learner took out of rounds, newest first, with why. */
export async function listPaused(db: Database, userId: string, now: Date) {
  const rows = await db
    .select({
      gloss: glossOf(word),
      id: word.id,
      lemma: word.lemma,
      pausedAt: wordPause.createdAt,
      pos: word.pos,
      reason: wordPause.reason,
      slug: word.slug,
      until: wordPause.until,
    })
    .from(wordPause)
    .innerJoin(word, and(eq(word.id, wordPause.wordId), approvedWord))
    .where(
      and(
        eq(wordPause.userId, userId),
        or(isNull(wordPause.until), gt(wordPause.until, now))
      )
    )
    .orderBy(desc(wordPause.createdAt), asc(word.id));
  return withMarks(db, userId, rows);
}

/**
 * "Add set to study": queues the set's words the learner hasn't met, in the
 * set's order, after anything already queued (product spec §7.6).
 */
export async function queueCollection(
  db: Database,
  userId: string,
  slug: string,
  /** Only words at these CEFR levels, as the set page's level filter shows. */
  levels?: readonly string[]
): Promise<{ queued: number }> {
  const [found] = await db
    .select({ id: collection.id })
    .from(collection)
    .where(and(eq(collection.slug, slug), eq(collection.review, "approved")))
    .limit(1);
  if (!found) {
    throw notFound();
  }
  const [members, [last]] = await Promise.all([
    db
      .select({
        cefr: wordCefr(sql`${word}.id`),
        wordId: collectionWord.wordId,
      })
      .from(collectionWord)
      .innerJoin(word, and(eq(word.id, collectionWord.wordId), approvedWord))
      .where(eq(collectionWord.collectionId, found.id))
      .orderBy(asc(collectionWord.position)),
    db
      .select({ position: max(studyQueue.position) })
      .from(studyQueue)
      .where(eq(studyQueue.userId, userId)),
  ]);
  const marks = await marksFor(
    db,
    userId,
    members.map((m) => m.wordId)
  );
  const fresh = members.filter((m) => {
    const mark = marks.get(m.wordId);
    const level = !levels || (m.cefr !== null && levels.includes(m.cefr));
    return level && mark?.stage === "new" && !mark.queued;
  });
  if (fresh.length === 0) {
    return { queued: 0 };
  }
  const start = (last?.position ?? 0) + 1;
  const values = fresh.map((m, index) => ({
    position: start + index,
    userId,
    wordId: m.wordId,
  }));
  // Three bound parameters per row keeps each insert under D1's limit.
  const [first, ...rest] = chunks(values, 30).map((part) =>
    db.insert(studyQueue).values(part).onConflictDoNothing()
  );
  if (first) {
    await db.batch([first, ...rest]);
  }
  return { queued: fresh.length };
}
