// Rewrites the database ids inside stored AI requests and answers, so a run
// made against one database can be replayed against another built from the
// same seed. Words are matched by slug and sentences by source_ref; the ids
// themselves differ between databases because they're auto-increment.

export interface IdMaps {
  /** From-database word id to to-database word id. */
  words: Map<number, number>;
  /** From-database sentence id to to-database sentence id. */
  sentences: Map<number, number>;
}

/** Ids a message referred to that the other database doesn't have. */
export interface Missing {
  words: Set<number>;
  sentences: Set<number>;
}

export function emptyMissing(): Missing {
  return { sentences: new Set(), words: new Set() };
}

function mapId(
  id: unknown,
  map: Map<number, number>,
  missing: Set<number>
): unknown {
  if (typeof id !== "number") {
    return id;
  }
  const to = map.get(id);
  if (to === undefined) {
    missing.add(id);
    return id;
  }
  return to;
}

/**
 * Remaps `{ words: [{ id, sentences: [{ id }], card_sentence, hide_sentences }] }`,
 * the shape of both the request (enrichMessage) and the model's answer. Text
 * that isn't that JSON (an empty or truncated answer) comes back unchanged:
 * replaying it fails to parse exactly as it did on the first database.
 */
export function remapMessage(
  text: string,
  maps: IdMaps,
  missing: Missing
): string {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return text;
  }
  const words = (json as { words?: unknown })?.words;
  if (!Array.isArray(words)) {
    return text;
  }
  for (const word of words as Record<string, unknown>[]) {
    word.id = mapId(word.id, maps.words, missing.words);
    if (Array.isArray(word.sentences)) {
      for (const sentence of word.sentences as Record<string, unknown>[]) {
        sentence.id = mapId(sentence.id, maps.sentences, missing.sentences);
      }
    }
    if ("card_sentence" in word) {
      word.card_sentence = mapId(
        word.card_sentence,
        maps.sentences,
        missing.sentences
      );
    }
    if (Array.isArray(word.hide_sentences)) {
      word.hide_sentences = word.hide_sentences.map((id) =>
        mapId(id, maps.sentences, missing.sentences)
      );
    }
  }
  return JSON.stringify(json);
}

export function remapWordIds(
  ids: number[],
  maps: IdMaps,
  missing: Missing
): number[] {
  return ids.map((id) => mapId(id, maps.words, missing.words) as number);
}
