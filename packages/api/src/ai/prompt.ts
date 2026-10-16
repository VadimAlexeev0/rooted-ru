import { WORD_FLAG_KINDS } from "@rooted-ru/db/schema/ai";
import type { WordFlagKind } from "@rooted-ru/db/schema/ai";
import { z } from "zod";

// The enrichment prompt and the checks its answer has to pass (plan §8, M9).
// Pure: the model call and the database live in ./enrich.

/** What the model sees for one word. */
export interface EnrichInput {
  id: number;
  /** Stressed lemma, "за́мок". */
  lemma: string;
  pos: string;
  gender: string | null;
  aspect: string | null;
  /** The seed's senses in order, keyed by position. */
  senses: { position: number; gloss: string; labels: string[] }[];
  sentences: { id: number; ru: string; en: string }[];
  /** An editor changed this word: keep their glosses. */
  edited: boolean;
}

export interface EnrichOutput {
  wordId: number;
  /** Learner glosses by sense position; empty when glosses are kept. */
  glosses: Record<string, string>;
  cardSentenceId: number | null;
  hiddenSentenceIds: number[];
  usageNote: string | null;
  flags: { kind: WordFlagKind; note: string }[];
}

export const MAX_GLOSS = 60;
export const MAX_NOTE = 400;
export const MAX_FLAG_NOTE = 300;

export const SYSTEM_PROMPT = `You edit a Russian to English dictionary for English-speaking learners. You get a json list of Russian words, each with its senses (glosses from Wiktionary, numbered by "pos") and example sentences (from Tatoeba, with English translations). Reply with json only.

Accuracy matters more than coverage. Only write what an experienced teacher of Russian would sign off on. When you are not sure of a fact, leave it out.

For each word return:
- "glosses": a short learner gloss for each sense, keyed by that sense's "pos" exactly as given, as it would appear on a flashcard. 1 to 5 words, at most 60 characters, no definitions, no parentheses unless they disambiguate. Verbs start with "to". Keep the meaning of that same sense; never move a meaning to another pos. A sense in square brackets, like "[with prepositional]", is a grammar heading for the senses after it, not a meaning: give it no gloss. Omit "glosses" (or return {}) if the word is marked "edited".
- "card_sentence": the id of the one example sentence best for a flashcard: a short, complete, natural sentence (not a fragment), correctly translated, showing the most common sense. null if none is good.
- "hide_sentences": ids of example sentences that are mistranslated, ungrammatical, offensive, or misleading for a learner. Usually empty. Never include card_sentence.
- "usage_note": two or three plain English sentences a learner would find useful: register, the case a verb or preposition takes, common collocations, false friends, or how it differs from a near synonym. Prefer one precise, correct point over several vague ones. Give Russian examples with stress marks. No slang or vulgar examples, and no idioms you are unsure exist. null when there is nothing useful to say beyond the glosses. Do not restate the glosses.
- "flags": likely errors in the data you were given, for a human editor. Do not fix them yourself. Each is {"kind": one of "stress", "gender", "aspect", "sense", "homograph", "other", "note": one sentence}. Use "stress" when the stress mark on the lemma looks wrong, "gender" or "aspect" when those look wrong, "sense" when a common meaning is missing or a gloss is wrong, "homograph" when the spelling has another word with different stress that learners confuse. Grammar headings in square brackets are expected, not errors. Only flag what you are confident about. Usually empty.

Russian text in your answer keeps stress marks (U+0301). Answer in this shape:
{"words": [{"id": 1, "glosses": {"1": "lock", "2": "padlock"}, "card_sentence": 12, "hide_sentences": [], "usage_note": null, "flags": []}]}`;

/** The user message for a batch of words. */
export function enrichMessage(words: EnrichInput[]): string {
  return JSON.stringify({
    words: words.map((w) => ({
      aspect: w.aspect ?? undefined,
      edited: w.edited || undefined,
      gender: w.gender ?? undefined,
      id: w.id,
      lemma: w.lemma,
      pos: w.pos,
      senses: w.senses.map((s) => ({
        gloss:
          s.labels.length > 0 ? `(${s.labels.join(", ")}) ${s.gloss}` : s.gloss,
        pos: s.position,
      })),
      sentences: w.sentences.map((s) => ({ en: s.en, id: s.id, ru: s.ru })),
    })),
  });
}

const answerSchema = z.object({
  words: z.array(
    z.object({
      card_sentence: z.number().int().nullable().optional(),
      flags: z
        .array(z.object({ kind: z.string(), note: z.string() }))
        .nullable()
        .optional(),
      glosses: z.record(z.string(), z.string()).nullable().optional(),
      hide_sentences: z.array(z.number().int()).nullable().optional(),
      id: z.number().int(),
      usage_note: z.string().nullable().optional(),
    })
  ),
});

/** A Wiktionary grammar heading standing in as a sense: "[with dative]". */
export const isHeading = (gloss: string) => /^\[[^\]]*\]$/u.test(gloss.trim());

const clean = (text: string) => text.replaceAll(/\s+/gu, " ").trim();

const isFlagKind = (kind: string): kind is WordFlagKind =>
  (WORD_FLAG_KINDS as readonly string[]).includes(kind);

/**
 * Checks the model's answer against what it was given: only known words,
 * sense positions and sentence ids survive, and lengths are capped. A word
 * the model skipped or garbled is left out, so the caller can count it as
 * failed.
 */
export function parseEnrichment(
  raw: string,
  words: EnrichInput[]
): EnrichOutput[] {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [];
  }
  const parsed = answerSchema.safeParse(json);
  if (!parsed.success) {
    return [];
  }
  const byId = new Map(words.map((w) => [w.id, w]));
  const out: EnrichOutput[] = [];
  const seen = new Set<number>();
  for (const answer of parsed.data.words) {
    const input = byId.get(answer.id);
    if (!input || seen.has(answer.id)) {
      continue;
    }
    seen.add(answer.id);
    // Grammar headings ("[with prepositional]") are not meanings to gloss.
    const positions = new Set(
      input.senses
        .filter((s) => !isHeading(s.gloss))
        .map((s) => String(s.position))
    );
    const sentenceIds = new Set(input.sentences.map((s) => s.id));

    const glosses: Record<string, string> = {};
    if (!input.edited) {
      for (const [position, gloss] of Object.entries(answer.glosses ?? {})) {
        const text = clean(gloss);
        if (positions.has(position) && text && text.length <= MAX_GLOSS) {
          glosses[position] = text;
        }
      }
    }
    const card =
      answer.card_sentence && sentenceIds.has(answer.card_sentence)
        ? answer.card_sentence
        : null;
    const hidden = [
      ...new Set(
        (answer.hide_sentences ?? []).filter(
          (sid) => sentenceIds.has(sid) && sid !== card
        )
      ),
    ];
    const note = clean(answer.usage_note ?? "");
    const flags = (answer.flags ?? [])
      .map((flag) => ({ kind: flag.kind, note: clean(flag.note) }))
      .filter(
        (flag): flag is { kind: WordFlagKind; note: string } =>
          isFlagKind(flag.kind) && flag.note.length > 0
      )
      .map((flag) => ({ ...flag, note: flag.note.slice(0, MAX_FLAG_NOTE) }))
      .slice(0, 5);
    out.push({
      cardSentenceId: card,
      flags,
      glosses,
      hiddenSentenceIds: hidden,
      // A note over the cap is dropped, not cut mid-sentence.
      usageNote: note && note.length <= MAX_NOTE ? note : null,
      wordId: input.id,
    });
  }
  return out;
}
