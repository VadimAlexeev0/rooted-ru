import type { Database } from "@rooted-ru/db";
import { aiRun, wordFlag } from "@rooted-ru/db/schema/ai";
import type { AiRunScope } from "@rooted-ru/db/schema/ai";
import {
  audio,
  contentSource,
  sentence,
  sentenceWord,
  word,
} from "@rooted-ru/db/schema/content";
import {
  and,
  asc,
  between,
  desc,
  eq,
  isNotNull,
  inArray,
  ne,
  notExists,
  sql,
  sum,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import type { AudioStore } from "../context";
import { chunks } from "../study/plan";
import { isCardSentence, notHiddenSentence } from "./applied";
import { MAX_RUN_WORDS } from "./enrich";
import { AUDIO_TOKENS_PER_SECOND, ttsCost, ttsLabel, voiceFolder } from "./tts";
import type { Speak, TtsConfig } from "./tts";

// Word audio runs (plan M9, §8): the headword and its card sentence, read by
// the stage's TTS voice, stored in R2 and live for learners straight away.
// Undo deletes the run's clips; learners then hear the previous recording,
// or the device's own voice.

export type Voice = Omit<TtsConfig, "apiKey">;

/** Words per Workflow step. Clips are made one at a time inside a step. */
export const AUDIO_BATCH_WORDS = 5;

/** The content source generated clips are credited to. */
export const AUDIO_SOURCE = {
  attribution: "Recordings generated with Google Gemini text-to-speech.",
  id: "ai-voice",
  licence: "Generated for Rooted Russian",
  licenceUrl: null,
  name: "Generated voice",
  position: 100,
  url: "https://ai.google.dev/gemini-api/docs/speech-generation",
};

/** One clip to make: a headword, or a word's card sentence. */
export interface Clip {
  kind: "word" | "sentence";
  /** word.id or sentence.id. */
  ownerId: number;
  /** The word the clip is for (a sentence clip's word). */
  wordId: number;
  /** Stress-marked text, sent as it is (plan §8). */
  text: string;
}

/** Seconds of speech, a first guess until an audio run finishes. */
const wordSeconds = 1.2;
const sentenceSeconds = (text: string) => 0.5 + text.length * 0.075;

const hasVoice = (
  owner: SQLiteColumn | SQL,
  label: string,
  column: "word_id" | "sentence_id"
) =>
  sql`exists (select 1 from ${audio} va where va.${sql.raw(column)} = ${owner} and va.voice = ${label})`;

/** Words an audio run with this scope covers, most frequent first. */
export async function audioScope(
  db: Database,
  scope: AiRunScope,
  voice: Voice
): Promise<number[]> {
  const label = ttsLabel(voice);
  const rows = await db
    .select({ id: word.id })
    .from(word)
    .where(
      and(
        ne(word.review, "rejected"),
        between(word.frequencyRank, Math.max(1, scope.fromRank), scope.toRank),
        scope.onlyNew
          ? notExists(
              db
                .select({ one: sql`1` })
                .from(audio)
                .where(and(eq(audio.wordId, word.id), eq(audio.voice, label)))
            )
          : undefined
      )
    )
    .orderBy(asc(word.frequencyRank), asc(word.id))
    .limit(MAX_RUN_WORDS);
  return rows.map((row) => row.id);
}

/**
 * The clips these words still need in this voice: the headword, and the
 * card sentence (the AI's pick, else the first example a learner sees).
 */
export async function clipsFor(
  db: Database,
  wordIds: number[],
  voice: Voice
): Promise<Clip[]> {
  const label = ttsLabel(voice);
  const out: Clip[] = [];
  for (const part of chunks(wordIds)) {
    // oxlint-disable-next-line no-await-in-loop -- one batch per chunk of ids
    const [words, examples] = await db.batch([
      db
        .select({
          id: word.id,
          lemma: word.lemma,
          recorded: sql<number>`${hasVoice(sql`${word}.id`, label, "word_id")}`,
        })
        .from(word)
        .where(inArray(word.id, part)),
      db
        .select({
          recorded: sql<number>`${hasVoice(sentence.id, label, "sentence_id")}`,
          ru: sentence.ru,
          sentenceId: sentence.id,
          wordId: sentenceWord.wordId,
        })
        .from(sentenceWord)
        .innerJoin(
          sentence,
          and(
            eq(sentence.id, sentenceWord.sentenceId),
            eq(sentence.review, "approved")
          )
        )
        .where(
          and(
            inArray(sentenceWord.wordId, part),
            notHiddenSentence(sentenceWord.wordId, sentence.id)
          )
        )
        .orderBy(
          desc(isCardSentence(sentenceWord.wordId, sentence.id)),
          sql`${sentence.sourceId} = 'tatoeba' desc`,
          asc(sentence.maxRank),
          asc(sentence.id)
        ),
    ]);
    const byId = new Map(words.map((w) => [w.id, w]));
    for (const id of part) {
      const w = byId.get(id);
      if (!w) {
        continue;
      }
      if (!w.recorded) {
        out.push({ kind: "word", ownerId: id, text: w.lemma, wordId: id });
      }
      const card = examples.find((e) => e.wordId === id);
      if (card && !card.recorded) {
        out.push({
          kind: "sentence",
          ownerId: card.sentenceId,
          text: card.ru,
          wordId: id,
        });
      }
    }
  }
  // A sentence can be two words' card sentence: record it once.
  const seen = new Set<string>();
  return out.filter((clip) => {
    const key = `${clip.kind}:${clip.ownerId}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** Audio tokens per second of speech in past audio runs, if any. */
async function audioTokensPerSecondSeen(db: Database) {
  const [[tokens], [length]] = await db.batch([
    db
      .select({ output: sum(aiRun.outputTokens).mapWith(Number) })
      .from(aiRun)
      .where(eq(aiRun.kind, "audio")),
    db
      .select({ ms: sum(audio.durationMs).mapWith(Number) })
      .from(audio)
      .where(isNotNull(audio.runId)),
  ]);
  return tokens?.output && length?.ms
    ? tokens.output / (length.ms / 1000)
    : null;
}

/** Words, clips and likely cost of an audio run. Shown before every run. */
export async function estimateAudio(
  db: Database,
  scope: AiRunScope,
  voice: Voice
) {
  const wordIds = await audioScope(db, scope, voice);
  const clips = await clipsFor(db, wordIds, voice);
  let seconds = 0;
  let chars = 0;
  for (const clip of clips) {
    seconds += clip.kind === "word" ? wordSeconds : sentenceSeconds(clip.text);
    chars += clip.text.length + (voice.style?.length ?? 0);
  }
  const perSecond =
    (await audioTokensPerSecondSeen(db)) ?? AUDIO_TOKENS_PER_SECOND;
  const usage = {
    inputTokens: Math.ceil(chars / 2),
    outputTokens: Math.ceil(seconds * perSecond),
  };
  return {
    clips: clips.length,
    estimateUsd: ttsCost(voice, usage),
    minutes: Math.round(seconds / 60),
    usage,
    wordIds,
    words: wordIds.length,
  };
}

/** Homographs among these words, each with the spellings it collides with. */
async function homographs(db: Database, wordIds: number[]) {
  // Single-table select: name the outer table, or "bare" binds to o.bare.
  const other = sql`(select group_concat(o.lemma, ', ') from ${word} o where o.bare = ${word}.bare and o.lemma != ${word}.lemma and o.review != 'rejected')`;
  const rows = await db
    .select({
      id: word.id,
      lemma: word.lemma,
      others: sql<string | null>`${other}`,
    })
    .from(word)
    .where(inArray(word.id, wordIds));
  return rows.filter(
    (row): row is { id: number; lemma: string; others: string } =>
      Boolean(row.others)
  );
}

export interface AudioBatchResult {
  clips: number;
  usage: { inputTokens: number; outputTokens: number };
}

/**
 * One Workflow step: records the clips these words still need, one at a
 * time, storing each and its row before the next, so a retry only redoes
 * what's missing. Homographs get a flag so an editor listens to them.
 */
export async function audioBatch(
  db: Database,
  store: AudioStore,
  speak: Speak,
  voice: Voice,
  runId: number,
  wordIds: number[]
): Promise<AudioBatchResult> {
  const label = ttsLabel(voice);
  const folder = voiceFolder(voice);
  await db.insert(contentSource).values(AUDIO_SOURCE).onConflictDoNothing();
  const clips = await clipsFor(db, wordIds, voice);
  const usage = { inputTokens: 0, outputTokens: 0 };
  for (const clip of clips) {
    // oxlint-disable-next-line no-await-in-loop -- one clip at a time, to stay inside provider rate limits
    const speech = await speak(clip.text);
    const key = `${folder}/${runId}/${clip.kind === "word" ? "w" : "s"}/${clip.ownerId}.wav`;
    // oxlint-disable-next-line no-await-in-loop -- stored before the next clip, so a retry skips it
    await store.put(key, speech.wav);
    usage.inputTokens += speech.usage.inputTokens;
    usage.outputTokens += speech.usage.outputTokens;
    // oxlint-disable-next-line no-await-in-loop -- see above
    await db.batch([
      db
        .insert(audio)
        .values({
          durationMs: speech.durationMs,
          key,
          review: "approved",
          runId,
          sentenceId: clip.kind === "sentence" ? clip.ownerId : null,
          sourceId: AUDIO_SOURCE.id,
          voice: label,
          wordId: clip.kind === "word" ? clip.ownerId : null,
        })
        .onConflictDoNothing(),
      db
        .update(aiRun)
        .set({
          costUsd: sql`${aiRun.costUsd} + ${ttsCost(voice, speech.usage)}`,
          inputTokens: sql`${aiRun.inputTokens} + ${speech.usage.inputTokens}`,
          outputTokens: sql`${aiRun.outputTokens} + ${speech.usage.outputTokens}`,
        })
        .where(eq(aiRun.id, runId)),
    ]);
  }

  const found = await homographs(db, wordIds);
  const already =
    found.length === 0
      ? []
      : await db
          .select({ wordId: wordFlag.wordId })
          .from(wordFlag)
          .where(
            and(
              eq(wordFlag.runId, runId),
              eq(wordFlag.kind, "homograph"),
              inArray(
                wordFlag.wordId,
                found.map((h) => h.id)
              )
            )
          );
  const flagged = new Set(already.map((row) => row.wordId));
  const newFlags = found
    .filter((h) => !flagged.has(h.id))
    .map((h) => ({
      kind: "homograph" as const,
      note: `Spelled like ${h.others}. Listen to check the recording says ${h.lemma}.`,
      runId,
      wordId: h.id,
    }));
  const statements = [];
  if (newFlags.length > 0) {
    statements.push(db.insert(wordFlag).values(newFlags));
  }
  statements.push(
    db
      .update(aiRun)
      .set({
        applied: sql`min(json_array_length(${aiRun.wordIds}), ${aiRun.applied} + ${wordIds.length})`,
      })
      .where(eq(aiRun.id, runId))
  );
  await db.batch(
    statements as [(typeof statements)[number], ...typeof statements]
  );
  return { clips: clips.length, usage };
}

/** Undoes an audio run: its clips go from R2 and the table, its flags are dismissed. */
export async function undoAudioRun(
  db: Database,
  store: AudioStore,
  runId: number,
  now: Date
) {
  const rows = await db
    .select({ key: audio.key })
    .from(audio)
    .where(eq(audio.runId, runId));
  for (const part of chunks(
    rows.map((row) => row.key),
    1000
  )) {
    // oxlint-disable-next-line no-await-in-loop -- R2 deletes up to 1,000 keys a call
    await store.delete(part);
  }
  await db.batch([
    db.delete(audio).where(eq(audio.runId, runId)),
    db
      .update(wordFlag)
      .set({ resolvedAt: now, status: "dismissed" })
      .where(and(eq(wordFlag.runId, runId), eq(wordFlag.status, "open"))),
    db.update(aiRun).set({ revertedAt: now }).where(eq(aiRun.id, runId)),
  ]);
  return { clips: rows.length, id: runId };
}

/** The newest approved clip's key for a word (pass its id column), or null. */
export const wordAudioKey = (wordId: SQLiteColumn | SQL): SQL<string | null> =>
  sql<
    string | null
  >`(select la.key from ${audio} la where la.word_id = ${wordId} and la.review = 'approved' order by la.id desc limit 1)`;

/** The newest approved clip's key for a sentence, or null. */
export const sentenceAudioKey = (
  sentenceId: SQLiteColumn | SQL
): SQL<string | null> =>
  sql<
    string | null
  >`(select la.key from ${audio} la where la.sentence_id = ${sentenceId} and la.review = 'approved' order by la.id desc limit 1)`;
