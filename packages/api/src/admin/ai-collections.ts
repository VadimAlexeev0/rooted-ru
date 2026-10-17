import { MOTIVATION } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import { wordEnrichment } from "@rooted-ru/db/schema/ai";
import { collection, collectionWord, word } from "@rooted-ru/db/schema/content";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { SITUATIONS, THEMES } from "../ai/prompt";
import { chunks } from "../study/plan";

// Explore sets from the AI's themes and situations (plan M9). An editor
// presses "Build sets from AI themes" in /admin/collections: each theme or
// situation with enough approved words becomes a set, in frequency order.
// A set an editor changed after its last build is left alone, and new sets
// wait for review like any other.

/** Fewer words than this make a thin set: it isn't built. */
export const MIN_SET_WORDS = 15;
/** The most common words of a big theme; the rest stay findable in search. */
export const MAX_SET_WORDS = 100;
/** Themes kept out of Explore: the words stay, a study set of them doesn't. */
const NOT_A_SET = new Set(["sex-and-intimacy"]);
const EDITOR_SOURCE = "rooted";
/**
 * The onboarding sets are the free ones (spec §8): each motivation's first
 * words come from one, so a free learner can always open it.
 */
export const STARTER_SLUGS: ReadonlySet<string> = new Set(
  Object.values(MOTIVATION).map((info) => info.starterSet)
);
/** collection_word rows per insert: 3 columns each. */
const WORDS_PER_INSERT = 30;

export interface AiSetSpec {
  slug: string;
  kind: "theme" | "situation";
  title: string;
  description: string;
}

/** "at-the-doctor" → "At the doctor". */
export function titleOf(slug: string): string {
  const words = slug.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "relatives, marriage…" → "Relatives, marriage…." */
function sentenceOf(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export const AI_SETS: AiSetSpec[] = [
  ...THEMES.map((theme) => ({
    description: sentenceOf(theme.description),
    kind: "theme" as const,
    slug: theme.slug,
    title: titleOf(theme.slug),
  })),
  ...SITUATIONS.map((situation) => ({
    description: sentenceOf(situation.description),
    kind: "situation" as const,
    slug: situation.slug,
    title: titleOf(situation.slug),
  })),
].filter((spec) => !NOT_A_SET.has(spec.slug));

/** Whether the next build may replace this set's words. */
export function buildable(row: {
  editedAt: Date | null;
  aiBuiltAt: Date | null;
}): boolean {
  if (row.editedAt === null) {
    return true;
  }
  return (
    row.aiBuiltAt !== null && row.editedAt.getTime() <= row.aiBuiltAt.getTime()
  );
}

/** Approved word ids carrying the slug in their live AI output, most common first. */
async function wordsFor(db: Database, spec: AiSetSpec): Promise<number[]> {
  const column =
    spec.kind === "theme" ? wordEnrichment.themes : wordEnrichment.situations;
  const rows = await db
    .select({ id: word.id })
    .from(wordEnrichment)
    .innerJoin(
      word,
      and(eq(word.id, wordEnrichment.wordId), eq(word.review, "approved"))
    )
    .where(
      and(
        eq(wordEnrichment.current, true),
        sql`exists (select 1 from json_each(${column}) j where j.value = ${spec.slug})`
      )
    )
    .orderBy(sql`${word.frequencyRank} is null`, asc(word.frequencyRank))
    .limit(MAX_SET_WORDS);
  return rows.map((row) => row.id);
}

export interface AiSetsResult {
  /** New sets, pending review. */
  created: string[];
  /** Existing sets whose words were rebuilt. */
  updated: string[];
  /** Sets an editor changed since the last build: left alone. */
  kept: string[];
  /** Themes with too few words for a set. */
  thin: string[];
}

/** Builds (or rebuilds) every Explore set from the AI's themes and situations. */
export async function buildAiCollections(
  db: Database,
  now: Date
): Promise<AiSetsResult> {
  const result: AiSetsResult = { created: [], kept: [], thin: [], updated: [] };
  const existing = await db
    .select({
      aiBuiltAt: collection.aiBuiltAt,
      editedAt: collection.editedAt,
      id: collection.id,
      slug: collection.slug,
    })
    .from(collection)
    .where(
      inArray(
        collection.slug,
        AI_SETS.map((spec) => spec.slug)
      )
    );
  const bySlug = new Map(existing.map((row) => [row.slug, row]));
  const [{ last } = { last: 0 }] = await db
    .select({ last: sql<number>`coalesce(max(${collection.position}), 0)` })
    .from(collection);
  let position = last;

  for (const spec of AI_SETS) {
    // oxlint-disable-next-line no-await-in-loop -- one set at a time keeps D1 calls small
    const ids = await wordsFor(db, spec);
    if (ids.length < MIN_SET_WORDS) {
      result.thin.push(spec.slug);
      continue;
    }
    const found = bySlug.get(spec.slug);
    if (found && !buildable(found)) {
      result.kept.push(spec.slug);
      continue;
    }
    let id = found?.id;
    if (id === undefined) {
      position += 1;
      // oxlint-disable-next-line no-await-in-loop -- sequential by design
      const [created] = await db
        .insert(collection)
        .values({
          aiBuiltAt: now,
          description: spec.description,
          editedAt: now,
          kind: spec.kind,
          position,
          slug: spec.slug,
          sourceId: EDITOR_SOURCE,
          starter: STARTER_SLUGS.has(spec.slug),
          title: spec.title,
        })
        .returning({ id: collection.id });
      id = created?.id;
      result.created.push(spec.slug);
    } else {
      // An existing set keeps its title, order and review; its words and,
      // where it had none, its description come from the AI.
      // oxlint-disable-next-line no-await-in-loop -- sequential by design
      await db
        .update(collection)
        .set({
          aiBuiltAt: now,
          description: sql`coalesce(${collection.description}, ${spec.description})`,
          editedAt: now,
          ...(STARTER_SLUGS.has(spec.slug) ? { starter: true } : {}),
          updatedAt: now,
        })
        .where(eq(collection.id, id));
      result.updated.push(spec.slug);
    }
    if (id === undefined) {
      continue;
    }
    const setId = id;
    const writes: BatchItem<"sqlite">[] = [
      db.delete(collectionWord).where(eq(collectionWord.collectionId, setId)),
      ...chunks(
        ids.map((wordId, index) => ({
          collectionId: setId,
          position: index,
          wordId,
        })),
        WORDS_PER_INSERT
      ).map((part) => db.insert(collectionWord).values(part)),
    ];
    // oxlint-disable-next-line no-await-in-loop -- sequential by design
    await db.batch(writes as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  return result;
}
