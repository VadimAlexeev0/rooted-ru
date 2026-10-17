import type { Database } from "@rooted-ru/db";
import { wordEnrichment } from "@rooted-ru/db/schema/ai";
import { and, eq, inArray } from "drizzle-orm";

import { chunks } from "../study/plan";

export interface Enrichment {
  wordId: number;
  government: string[];
  collocations: { ru: string; en: string }[];
  confusables: { wordId: number; note: string }[];
}

/** The current enrichment of each word, keyed by word id. */
export async function enrichmentById(
  db: Database,
  ids: readonly number[]
): Promise<Map<number, Enrichment>> {
  const parts = await Promise.all(
    chunks([...new Set(ids)]).map((part) =>
      db
        .select({
          collocations: wordEnrichment.collocations,
          confusables: wordEnrichment.confusables,
          government: wordEnrichment.government,
          wordId: wordEnrichment.wordId,
        })
        .from(wordEnrichment)
        .where(
          and(
            inArray(wordEnrichment.wordId, part),
            eq(wordEnrichment.current, true)
          )
        )
    )
  );
  return new Map(parts.flat().map((row) => [row.wordId, row]));
}
