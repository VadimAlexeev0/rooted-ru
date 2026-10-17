import { ORPCError } from "@orpc/server";
import { stripStress } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import {
  aiResponse,
  aiRun,
  wordEnrichment,
  wordFlag,
} from "@rooted-ru/db/schema/ai";
import type {
  AiRunKind,
  AiRunScope,
  AiRunStatus,
} from "@rooted-ru/db/schema/ai";
import {
  sense,
  sentence,
  sentenceWord,
  word,
  wordForm,
  wordRelation,
} from "@rooted-ru/db/schema/content";
import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  gte,
  inArray,
  ne,
  notExists,
  sql,
  sum,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { alias } from "drizzle-orm/sqlite-core";

import { chunks } from "../study/plan";
import { costOf, isAnthropic } from "./model";
import type { BatchOutcome, Batches, Chat, ChatResult, Usage } from "./model";
import { SYSTEM_PROMPT, enrichMessage, parseEnrichment } from "./prompt";
import type { EnrichInput, EnrichOutput } from "./prompt";
import { addKnown, checkStress, russianWords } from "./stress-check";
import type { KnownStress } from "./stress-check";

// Enrichment runs (plan M9, §8): pick the words, estimate the cost, then the
// Workflow calls `enrichBatch` once per batch. Output is applied straight
// away and every change can be undone, per word or per run.

/**
 * Words per model call. One: in the 16-word comparison (17 Oct 2026) one
 * word per call cost the same as four (the cached prompt makes the extra
 * input cheap, and thinking per word didn't change), words in a shared call
 * leaked into each other's answers, and a bad answer loses one word, not four.
 */
export const BATCH_WORDS = 1;
/** Example sentences the model sees per word: enough that a good card sentence is usually among them. */
export const MAX_SENTENCES = 12;
/** Words one run can cover. */
export const MAX_RUN_WORDS = 6000;

/**
 * Tokens per word before a run with this model has finished. From the
 * 56-word trial with the full set of fields (17 Oct 2026): Claude Haiku 5.5
 * at high effort, one word per call, used about 7,700 in (mostly the cached
 * prompt, so the estimate errs high) and 4,200 out, thinking included.
 */
const DEFAULT_PER_WORD: Usage = { inputTokens: 7700, outputTokens: 4200 };

/**
 * Runs with more words than this go through the provider's message batches
 * (half price, slower); smaller ones get answers straight away.
 */
export const BATCH_API_MIN_WORDS = 100;
/**
 * Requests per message batch. Each request carries the whole prompt (about
 * 30 KB), so 250 keeps a submit near 8 MB, well inside a Worker's memory,
 * and a 5,000-word run near 200 Workflow steps.
 */
export const BATCH_API_REQUESTS = 250;

export const usesBatchApi = (model: string, words: number) =>
  isAnthropic(model) && words > BATCH_API_MIN_WORDS;

/** Finished words needed before past runs replace the default. */
const HISTORY_MIN_WORDS = 20;

/** The words a run with this scope covers, most frequent first. */
export async function scopeWordIds(
  db: Database,
  scope: AiRunScope
): Promise<number[]> {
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
                .from(wordEnrichment)
                .where(
                  and(
                    eq(wordEnrichment.wordId, word.id),
                    eq(wordEnrichment.current, true)
                  )
                )
            )
          : undefined
      )
    )
    .orderBy(asc(word.frequencyRank), asc(word.id))
    .limit(MAX_RUN_WORDS);
  return rows.map((row) => row.id);
}

/**
 * Tokens per word: the average of finished runs with this model label (models
 * think at very different lengths), or a default.
 */
async function tokensPerWord(
  db: Database,
  model: string | undefined
): Promise<Usage & { basis: string }> {
  const [row] = await db
    .select({
      applied: sum(aiRun.applied).mapWith(Number),
      input: sum(aiRun.inputTokens).mapWith(Number),
      output: sum(aiRun.outputTokens).mapWith(Number),
    })
    .from(aiRun)
    .where(
      and(
        eq(aiRun.kind, "enrich"),
        gte(aiRun.applied, 1),
        model ? eq(aiRun.model, model) : undefined
      )
    );
  if (!row?.applied || row.applied < HISTORY_MIN_WORDS) {
    return { ...DEFAULT_PER_WORD, basis: "default" };
  }
  return {
    basis: "history",
    inputTokens: Math.ceil((row.input ?? 0) / row.applied),
    outputTokens: Math.ceil((row.output ?? 0) / row.applied),
  };
}

/** `model` is the stage's run label, e.g. "claude-haiku-5-5, thinking low". */
export async function estimateRun(
  db: Database,
  scope: AiRunScope,
  model?: string
) {
  const wordIds = await scopeWordIds(db, scope);
  const perWord = await tokensPerWord(db, model);
  const usage = {
    inputTokens: perWord.inputTokens * wordIds.length,
    outputTokens: perWord.outputTokens * wordIds.length,
  };
  return {
    basis: perWord.basis,
    estimateUsd: costOf(
      usage,
      model,
      model ? usesBatchApi(model, wordIds.length) : false
    ),
    usage,
    wordIds,
    words: wordIds.length,
  };
}

/**
 * Records a run of either kind, unless one is still going (one at a time,
 * so spend stays easy to follow). The caller then starts its Workflow.
 */
export async function insertRun(
  db: Database,
  input: {
    kind: AiRunKind;
    scope: AiRunScope;
    model: string;
    startedBy: string;
    wordIds: number[];
    estimateUsd: number;
  }
) {
  const running = await db
    .select({ id: aiRun.id })
    .from(aiRun)
    .where(eq(aiRun.status, "running"))
    .limit(1);
  if (running.length > 0) {
    throw new ORPCError("CONFLICT", {
      message: "Another run is still going. Wait for it, or cancel it.",
    });
  }
  if (input.wordIds.length === 0) {
    throw new ORPCError("BAD_REQUEST", { message: "No words in that range." });
  }
  const [run] = await db
    .insert(aiRun)
    .values(input)
    .returning({ id: aiRun.id });
  if (!run) {
    throw new Error("run insert returned nothing");
  }
  return {
    estimateUsd: input.estimateUsd,
    id: run.id,
    words: input.wordIds.length,
  };
}

/** Records a new enrichment run; the caller then starts its Workflow. */
export async function createRun(
  db: Database,
  input: { scope: AiRunScope; model: string; startedBy: string }
) {
  const estimate = await estimateRun(db, input.scope, input.model);
  return await insertRun(db, {
    ...input,
    estimateUsd: estimate.estimateUsd,
    kind: "enrich",
    wordIds: estimate.wordIds,
  });
}

export async function setRunInstance(
  db: Database,
  runId: number,
  instanceId: string
) {
  await db.update(aiRun).set({ instanceId }).where(eq(aiRun.id, runId));
}

export async function runInstanceId(db: Database, runId: number) {
  const [run] = await db
    .select({ instanceId: aiRun.instanceId })
    .from(aiRun)
    .where(eq(aiRun.id, runId));
  return run?.instanceId ?? null;
}

export async function runStatus(db: Database, runId: number) {
  const [run] = await db
    .select({ status: aiRun.status })
    .from(aiRun)
    .where(eq(aiRun.id, runId));
  return run?.status ?? null;
}

/** Counts words in a batch that ran out of retries. */
export async function recordFailed(db: Database, runId: number, words: number) {
  await db
    .update(aiRun)
    .set({ failed: sql`${aiRun.failed} + ${words}` })
    .where(eq(aiRun.id, runId));
}

/** The run's word ids and status, for the Workflow. */
export async function runPlan(db: Database, runId: number) {
  const [run] = await db
    .select({ status: aiRun.status, wordIds: aiRun.wordIds })
    .from(aiRun)
    .where(eq(aiRun.id, runId));
  return run ?? null;
}

/** Entries spelled like these words (other parts of speech, homographs), with their first gloss. */
async function otherEntries(
  db: Database,
  words: { bare: string }[]
): Promise<
  { id: number; bare: string; lemma: string; pos: string; gloss: string }[]
> {
  const bares = [...new Set(words.map((w) => w.bare))];
  if (bares.length === 0) {
    return [];
  }
  const rows = await db
    .select({
      bare: word.bare,
      gloss: sql<string>`(select ${sense.gloss} from ${sense} where ${sense.wordId} = ${word.id} and ${sense.gloss} not like '[%' order by ${sense.position} limit 1)`,
      id: word.id,
      lemma: word.lemma,
      pos: word.pos,
    })
    .from(word)
    .where(and(inArray(word.bare, bares), ne(word.review, "rejected")));
  return rows.map((row) => ({ ...row, gloss: row.gloss ?? "" }));
}

/** The rows `enrichInputs` reads, so trials can build the same inputs from a dump. */
export interface InputRows {
  words: {
    id: number;
    bare: string;
    lemma: string;
    pos: string;
    gender: string | null;
    aspect: string | null;
    frequencyRank: number;
  }[];
  /** Aspect partners from word_relation. */
  partners: { wordId: number; lemma: string }[];
  senses: {
    wordId: number;
    position: number;
    gloss: string;
    labels: string[] | null;
  }[];
  forms: { wordId: number; form: string; tags: string[] }[];
  /** Best first: Tatoeba, then most common words, then id. */
  sentences: { wordId: number; id: number; ru: string; en: string }[];
  others: {
    id: number;
    bare: string;
    lemma: string;
    pos: string;
    gloss: string;
  }[];
}

/** Pure: what the model sees for each word, in `wordIds` order. */
export function assembleInputs(
  wordIds: number[],
  rows: InputRows
): EnrichInput[] {
  const byId = new Map(rows.words.map((w) => [w.id, w]));
  const out: EnrichInput[] = [];
  for (const id of wordIds) {
    const w = byId.get(id);
    if (!w) {
      continue;
    }
    out.push({
      aspect: w.aspect,
      aspectPartners: rows.partners
        .filter((p) => p.wordId === id)
        .map((p) => p.lemma),
      forms: rows.forms
        .filter((f) => f.wordId === id)
        .map(({ form, tags }) => ({ form, tags })),
      frequencyRank: w.frequencyRank,
      gender: w.gender,
      id,
      lemma: w.lemma,
      others: rows.others
        .filter((o) => o.bare === w.bare && o.id !== id)
        .map(({ gloss, lemma, pos }) => ({ gloss, lemma, pos })),
      pos: w.pos,
      senses: rows.senses
        .filter((s) => s.wordId === id)
        .map((s) => ({
          gloss: s.gloss,
          labels: s.labels ?? [],
          position: s.position,
        })),
      sentences: rows.sentences
        .filter((s) => s.wordId === id)
        .slice(0, MAX_SENTENCES)
        .map(({ en, id: sentenceId, ru }) => ({ en, id: sentenceId, ru })),
    });
  }
  return out;
}

async function loadInputs(
  db: Database,
  wordIds: number[]
): Promise<EnrichInput[]> {
  if (wordIds.length === 0) {
    return [];
  }
  const partner = alias(word, "partner");
  const [words, senses, forms, sentences, partners] = await db.batch([
    db
      .select({
        aspect: word.aspect,
        bare: word.bare,
        frequencyRank: word.frequencyRank,
        gender: word.gender,
        id: word.id,
        lemma: word.lemma,
        pos: word.pos,
      })
      .from(word)
      .where(inArray(word.id, wordIds)),
    db
      .select({
        gloss: sense.gloss,
        labels: sense.labels,
        position: sense.position,
        wordId: sense.wordId,
      })
      .from(sense)
      .where(inArray(sense.wordId, wordIds))
      .orderBy(asc(sense.wordId), asc(sense.position)),
    db
      .select({
        form: wordForm.form,
        tags: wordForm.tags,
        wordId: wordForm.wordId,
      })
      .from(wordForm)
      .where(inArray(wordForm.wordId, wordIds))
      .orderBy(asc(wordForm.wordId), asc(wordForm.position)),
    db
      .select({
        en: sentence.en,
        id: sentence.id,
        ru: sentence.ru,
        wordId: sentenceWord.wordId,
      })
      .from(sentenceWord)
      .innerJoin(
        sentence,
        and(
          eq(sentence.id, sentenceWord.sentenceId),
          ne(sentence.review, "rejected")
        )
      )
      .where(inArray(sentenceWord.wordId, wordIds))
      .orderBy(
        sql`${sentence.sourceId} = 'tatoeba' desc`,
        asc(sentence.maxRank),
        asc(sentence.id)
      ),
    db
      .select({ lemma: partner.lemma, wordId: wordRelation.wordId })
      .from(wordRelation)
      .innerJoin(
        partner,
        and(
          eq(partner.id, wordRelation.relatedWordId),
          ne(partner.review, "rejected")
        )
      )
      .where(
        and(
          inArray(wordRelation.wordId, wordIds),
          eq(wordRelation.kind, "aspect_partner")
        )
      ),
  ]);
  const others = await otherEntries(db, words);
  return assembleInputs(wordIds, {
    forms,
    others,
    partners,
    senses,
    sentences,
    words,
  });
}

/** What the model sees for each word, in the order given. */
export async function enrichInputs(
  db: Database,
  wordIds: number[]
): Promise<EnrichInput[]> {
  const parts: EnrichInput[][] = [];
  // D1 binds at most 100 values per query.
  for (const part of chunks(wordIds, 90)) {
    // oxlint-disable-next-line no-await-in-loop -- a few chunks, one after another
    parts.push(await loadInputs(db, part));
  }
  return parts.flat();
}

/** An answer ready to store: its confusables resolved to dictionary words. */
type Checked = Omit<EnrichOutput, "confusables"> & {
  confusables: { wordId: number; note: string }[];
};

const enrichmentValues = (output: Checked) => ({
  cardSentenceId: output.cardSentenceId,
  cefr: output.cefr,
  cognate: output.cognate,
  collocations: output.collocations,
  confusables: output.confusables,
  draftSentence: output.draftSentence,
  emoji: output.emoji,
  falseFriend: output.falseFriend,
  glosses: output.glosses,
  government: output.government,
  hiddenSentenceIds: output.hiddenSentenceIds,
  register: output.register,
  senseRanks: output.senseRanks,
  situations: output.situations,
  themes: output.themes,
  usageNote: output.usageNote,
});

/** Statements that make `output` the word's live AI output for this run. */
function applyStatements(
  db: Database,
  runId: number,
  output: Checked
): BatchItem<"sqlite">[] {
  const statements: BatchItem<"sqlite">[] = [
    db
      .update(wordEnrichment)
      .set({ current: false })
      .where(
        and(
          eq(wordEnrichment.wordId, output.wordId),
          eq(wordEnrichment.current, true),
          ne(wordEnrichment.runId, runId)
        )
      ),
    db
      .insert(wordEnrichment)
      .values({ ...enrichmentValues(output), runId, wordId: output.wordId })
      .onConflictDoUpdate({
        set: { ...enrichmentValues(output), current: true, revertedAt: null },
        target: [wordEnrichment.runId, wordEnrichment.wordId],
      }),
    // A retried batch replaces its own flags rather than adding copies.
    db
      .delete(wordFlag)
      .where(
        and(
          eq(wordFlag.runId, runId),
          eq(wordFlag.wordId, output.wordId),
          eq(wordFlag.status, "open")
        )
      ),
  ];
  if (output.flags.length > 0) {
    statements.push(
      db.insert(wordFlag).values(
        output.flags.map((flag) => ({
          kind: flag.kind,
          note: flag.note,
          runId,
          wordId: output.wordId,
        }))
      )
    );
  }
  return statements;
}

/** Stressed spellings the seed knows for these bare words (forms and lemmas). */
async function knownStress(
  db: Database,
  bares: string[]
): Promise<KnownStress> {
  const known: KnownStress = new Map();
  // D1 binds at most 100 values per query.
  const parts = chunks(bares, 90);
  const rows = await Promise.all(
    parts.flatMap((part) => [
      db
        .select({ stressed: wordForm.form })
        .from(wordForm)
        .where(inArray(wordForm.bare, part)),
      db
        .select({ stressed: word.lemma })
        .from(word)
        .where(and(inArray(word.bare, part), ne(word.review, "rejected"))),
    ])
  );
  for (const row of rows.flat()) {
    addKnown(known, row.stressed);
  }
  return known;
}

/** Every piece of text in an answer that can hold Russian, rewritten by `fix`. */
function mapRussian(
  output: EnrichOutput,
  fix: (text: string) => string
): EnrichOutput {
  const fixOrNull = (text: string | null) => (text ? fix(text) : text);
  return {
    ...output,
    collocations: output.collocations.map((c) => ({ ...c, ru: fix(c.ru) })),
    confusables: output.confusables.map((c) => ({
      lemma: fix(c.lemma),
      note: fix(c.note),
    })),
    draftSentence: output.draftSentence
      ? { ...output.draftSentence, ru: fix(output.draftSentence.ru) }
      : null,
    falseFriend: fixOrNull(output.falseFriend),
    government: output.government.map(fix),
    usageNote: fixOrNull(output.usageNote),
  };
}

/**
 * Puts the stress marks in every Russian phrase through the dictionary
 * check, and resolves confusables to approved dictionary words (dropping
 * any the dictionary doesn't have).
 */
async function checkOutputs(
  db: Database,
  outputs: EnrichOutput[]
): Promise<Checked[]> {
  const bares = new Set<string>();
  for (const output of outputs) {
    mapRussian(output, (text) => {
      for (const bare of russianWords(text)) {
        bares.add(bare);
      }
      return text;
    });
  }
  const known = await knownStress(db, [...bares]);
  const checked = outputs.map((output) =>
    mapRussian(output, (text) => checkStress(text, known).text)
  );
  const lemmas = [
    ...new Set(
      checked.flatMap((o) => o.confusables.map((c) => stripStress(c.lemma)))
    ),
  ];
  const found = await Promise.all(
    chunks(lemmas, 90).map((part) =>
      db
        .select({ bare: word.bare, id: word.id, lemma: word.lemma })
        .from(word)
        .where(and(inArray(word.bare, part), eq(word.review, "approved")))
        .orderBy(asc(word.frequencyRank))
    )
  );
  const bySpelling = Map.groupBy(found.flat(), (row) => row.bare);
  // The entry with this exact stress, else the most frequent other entry
  // with this spelling.
  const resolve = (lemma: string, self: number) => {
    const rows = (bySpelling.get(stripStress(lemma)) ?? []).filter(
      (row) => row.id !== self
    );
    const lower = lemma.toLowerCase();
    return (rows.find((row) => row.lemma.toLowerCase() === lower) ?? rows[0])
      ?.id;
  };
  return checked.map((output) => ({
    ...output,
    confusables: output.confusables.flatMap((c) => {
      const wordId = resolve(c.lemma, output.wordId);
      return wordId ? [{ note: c.note, wordId }] : [];
    }),
  }));
}

/** A word Claude's safeguards declined even on its own. */
interface Refusal {
  wordId: number;
  category: string;
}

/** One model call: what it was asked about and what came back. */
interface Call {
  result: ChatResult;
  wordIds: number[];
  request: string;
  /** Already in ai_response (a message batch result stored on arrival). */
  stored?: boolean;
}

interface Answers {
  outputs: EnrichOutput[];
  calls: Call[];
  refusals: Refusal[];
}

/** What a stored response says about itself. */
const responseStatus = (result: ChatResult) => {
  if (result.refused) {
    return "refused" as const;
  }
  return result.truncated ? ("truncated" as const) : ("succeeded" as const);
};

const callRow = (runId: number, call: Call) => ({
  content: call.result.content,
  costUsd: call.result.costUsd,
  error: call.result.refused ?? null,
  inputTokens: call.result.usage.inputTokens,
  outputTokens: call.result.usage.outputTokens,
  request: call.request,
  runId,
  status: responseStatus(call.result),
  stopReason: call.result.stopReason ?? null,
  wordIds: call.wordIds,
});

type ResponseRow = typeof aiResponse.$inferInsert;

/**
 * Stores raw responses before anything else happens to them. A batch
 * result is stored once, however often its step is retried.
 */
async function storeResponses(db: Database, rows: ResponseRow[]) {
  const statements: BatchItem<"sqlite">[] = rows.map((row) =>
    db.insert(aiResponse).values(row).onConflictDoNothing()
  );
  for (const part of chunks(statements, 50)) {
    // oxlint-disable-next-line no-await-in-loop -- D1 batches are capped, so store in order
    await db.batch(part as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
}

/** The answer to one call that needs no further model call. */
function settle(result: ChatResult, inputs: EnrichInput[]) {
  if (result.refused) {
    return {
      outputs: [],
      refusals: inputs.map((input) => ({
        category: result.refused ?? "unspecified",
        wordId: input.id,
      })),
    };
  }
  // A cut-off answer won't parse; its words count as failed.
  return {
    outputs: result.truncated ? [] : parseEnrichment(result.content, inputs),
    refusals: [],
  };
}

/**
 * Asks the model about these words. A refused or cut-off request is split
 * in halves and asked again, so one word the safeguards decline can't sink
 * the words around it. A word refused on its own is recorded, flagged for an
 * editor and left without AI output.
 */
export async function answerWords(
  chat: Chat,
  inputs: EnrichInput[]
): Promise<Answers> {
  const request = enrichMessage(inputs);
  const result = await chat(SYSTEM_PROMPT, request);
  const call: Call = { request, result, wordIds: inputs.map((i) => i.id) };
  // A refused or cut-off request is split, so one word can't sink the
  // others; the same words together would hit the same refusal or cap.
  if ((result.refused || result.truncated) && inputs.length > 1) {
    const half = Math.ceil(inputs.length / 2);
    const parts = await Promise.all([
      answerWords(chat, inputs.slice(0, half)),
      answerWords(chat, inputs.slice(half)),
    ]);
    return {
      calls: [call, ...parts.flatMap((part) => part.calls)],
      outputs: parts.flatMap((part) => part.outputs),
      refusals: parts.flatMap((part) => part.refusals),
    };
  }
  return { calls: [call], ...settle(result, inputs) };
}

const refusalFlag = (refusal: Refusal) => ({
  kind: "refused" as const,
  note: `Claude declined this word (${refusal.category}), so it has no AI output yet.`,
});

export interface BatchResult {
  applied: number;
  failed: number;
  refused: number;
  usage: Usage;
}

/** Applies answers to the database and adds their cost and tokens to the run. */
async function applyAnswers(
  db: Database,
  runId: number,
  inputs: EnrichInput[],
  answers: Answers,
  { replay = false } = {}
): Promise<BatchResult> {
  // The raw responses go in first, on their own, so nothing paid for is lost
  // if anything below fails.
  await storeResponses(
    db,
    answers.calls
      .filter((call) => !call.stored)
      .map((call) => callRow(runId, call))
  );
  const outputs = await checkOutputs(db, answers.outputs);
  // A replay only re-applies answers; the words were counted the first time.
  const failed = replay ? 0 : inputs.length - outputs.length;
  const usage = { inputTokens: 0, outputTokens: 0 };
  for (const call of answers.calls) {
    usage.inputTokens += call.result.usage.inputTokens;
    usage.outputTokens += call.result.usage.outputTokens;
  }
  const statements = outputs.flatMap((output) =>
    applyStatements(db, runId, output)
  );
  // A refused word gets a flag, so an editor sees it. Replaced on a retry.
  for (const refusal of answers.refusals) {
    statements.push(
      db
        .delete(wordFlag)
        .where(
          and(
            eq(wordFlag.runId, runId),
            eq(wordFlag.wordId, refusal.wordId),
            eq(wordFlag.status, "open")
          )
        ),
      db.insert(wordFlag).values({
        ...refusalFlag(refusal),
        runId,
        wordId: refusal.wordId,
      })
    );
  }
  statements.push(
    db
      .update(aiRun)
      .set({
        // Counted from the rows, so a retried batch isn't counted twice.
        applied: sql`(select count(*) from ${wordEnrichment} where ${wordEnrichment.runId} = ${runId})`,
        // Summed from the stored responses, so a retried step can't count
        // a response twice.
        costUsd: sql`(select coalesce(sum(${aiResponse.costUsd}), 0) from ${aiResponse} where ${aiResponse.runId} = ${runId})`,
        failed: sql`${aiRun.failed} + ${failed}`,
        inputTokens: sql`(select coalesce(sum(${aiResponse.inputTokens}), 0) from ${aiResponse} where ${aiResponse.runId} = ${runId})`,
        outputTokens: sql`(select coalesce(sum(${aiResponse.outputTokens}), 0) from ${aiResponse} where ${aiResponse.runId} = ${runId})`,
      })
      .where(eq(aiRun.id, runId))
  );
  for (const part of chunks(statements, 90)) {
    // oxlint-disable-next-line no-await-in-loop -- D1 batches are capped, so apply in order
    await db.batch(part as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  return {
    applied: outputs.length,
    failed,
    refused: answers.refusals.length,
    usage,
  };
}

/**
 * One Workflow step: asks the model about these words and applies what comes
 * back. Words the model skipped or garbled count as failed and keep their
 * previous output. Safe to retry.
 */
export async function enrichBatch(
  db: Database,
  chat: Chat,
  runId: number,
  wordIds: number[]
): Promise<BatchResult> {
  const inputs = await enrichInputs(db, wordIds);
  if (inputs.length === 0) {
    return {
      applied: 0,
      failed: 0,
      refused: 0,
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  }
  return await applyAnswers(db, runId, inputs, await answerWords(chat, inputs));
}

/** Inputs for every word in these batches, loaded together. */
async function inputsById(db: Database, wordBatches: number[][]) {
  const inputs = await enrichInputs(db, wordBatches.flat());
  return new Map(inputs.map((input) => [input.id, input]));
}

const pick = (byId: Map<number, EnrichInput>, wordIds: number[]) =>
  wordIds.flatMap((id) => {
    const input = byId.get(id);
    return input ? [input] : [];
  });

/**
 * Sends one slice of the run's word batches as a message batch and records
 * it on the run. If the run already has a batch in flight (this step is
 * being retried after it was sent), returns that one instead of paying twice.
 */
export async function submitBatch(
  db: Database,
  batches: Batches,
  runId: number,
  wordBatches: number[][],
  firstIndex: number
): Promise<string> {
  const [run] = await db
    .select({ batchId: aiRun.batchId })
    .from(aiRun)
    .where(eq(aiRun.id, runId));
  if (run?.batchId) {
    return run.batchId;
  }
  const byId = await inputsById(db, wordBatches);
  const requests = wordBatches.map((wordIds, offset) => ({
    id: String(firstIndex + offset),
    system: SYSTEM_PROMPT,
    user: enrichMessage(pick(byId, wordIds)),
  }));
  const batchId = await batches.submit(requests);
  await db.update(aiRun).set({ batchId }).where(eq(aiRun.id, runId));
  return batchId;
}

/**
 * Whether a batch result needs its words asked again, directly: errors and
 * expiries (not billed), and refused or cut-off requests of several words,
 * which the direct path splits.
 */
function needsRetry(outcome: BatchOutcome, words: number) {
  if ("failed" in outcome) {
    return true;
  }
  return Boolean(outcome.refused || outcome.truncated) && words > 1;
}

/**
 * Applies a finished message batch. Refused answers are split and asked
 * again straight away; word batches that errored or expired are returned
 * by index, for the Workflow to retry one step at a time.
 */
export async function collectBatch(
  db: Database,
  batches: Batches,
  runId: number,
  batchId: string,
  wordBatches: number[][],
  firstIndex: number
): Promise<number[]> {
  const results = await batches.results(batchId);
  const byId = await inputsById(db, wordBatches);
  const slice = wordBatches.map((wordIds, offset) => {
    const customId = String(firstIndex + offset);
    const inputs = pick(byId, wordIds);
    return {
      customId,
      index: firstIndex + offset,
      inputs,
      outcome: results.get(customId) ?? { failed: "missing from the results" },
      request: enrichMessage(inputs),
      wordIds,
    };
  });
  // Every result is stored as it arrived, before it is parsed or applied.
  await storeResponses(
    db,
    slice.map(({ customId, outcome, request, wordIds }) =>
      "failed" in outcome
        ? {
            batchId,
            customId,
            error: outcome.failed,
            request,
            runId,
            status: "failed" as const,
            wordIds,
          }
        : {
            ...callRow(runId, { request, result: outcome, wordIds }),
            batchId,
            customId,
          }
    )
  );
  const retry: number[] = [];
  // The whole slice is applied together, so a 250-request slice costs a
  // handful of database round trips rather than hundreds. Nothing here asks
  // the model: words that need another call are retried by their own steps.
  const applied: EnrichInput[] = [];
  const all: Answers = { calls: [], outputs: [], refusals: [] };
  for (const { index, inputs, outcome, request, wordIds } of slice) {
    if (!needsRetry(outcome, inputs.length)) {
      const result = outcome as ChatResult;
      const answer = settle(result, inputs);
      all.calls.push({ request, result, stored: true, wordIds });
      // A garbled answer is retried; its cost still counts.
      if (
        answer.outputs.length > 0 ||
        answer.refusals.length > 0 ||
        result.truncated
      ) {
        applied.push(...inputs);
        all.outputs.push(...answer.outputs);
        all.refusals.push(...answer.refusals);
        continue;
      }
    } else if (!("failed" in outcome)) {
      all.calls.push({ request, result: outcome, stored: true, wordIds });
    }
    retry.push(index);
  }
  await applyAnswers(db, runId, applied, all);
  await db.update(aiRun).set({ batchId: null }).where(eq(aiRun.id, runId));
  return retry;
}

/**
 * Applies a run's stored responses again, without asking the model: for when
 * the parser or the apply step had a bug. Later responses for a word win, as
 * they did when the run was live. Costs nothing.
 */
export async function replayRun(db: Database, runId: number) {
  const rows = await db
    .select({
      content: aiResponse.content,
      error: aiResponse.error,
      status: aiResponse.status,
      wordIds: aiResponse.wordIds,
    })
    .from(aiResponse)
    .where(and(eq(aiResponse.runId, runId), ne(aiResponse.status, "failed")))
    .orderBy(asc(aiResponse.id));
  const byId = await inputsById(
    db,
    rows.map((row) => row.wordIds)
  );
  const applied: EnrichInput[] = [];
  const all: Answers = { calls: [], outputs: [], refusals: [] };
  for (const row of rows) {
    const inputs = pick(byId, row.wordIds);
    const answer = settle(
      {
        content: row.content,
        costUsd: 0,
        refused:
          row.status === "refused" ? (row.error ?? "unspecified") : undefined,
        truncated: row.status === "truncated",
        usage: { inputTokens: 0, outputTokens: 0 },
      },
      inputs
    );
    applied.push(...inputs);
    all.outputs.push(...answer.outputs);
    all.refusals.push(...answer.refusals);
  }
  const result = await applyAnswers(db, runId, applied, all, { replay: true });
  return { applied: result.applied, responses: rows.length };
}

/** The run's message batch in flight, if any, so a cancel can stop it. */
export async function runBatchId(db: Database, runId: number) {
  const [run] = await db
    .select({ batchId: aiRun.batchId })
    .from(aiRun)
    .where(eq(aiRun.id, runId));
  return run?.batchId ?? null;
}

/** Ends a run that is still going. */
export async function finishRun(
  db: Database,
  runId: number,
  status: Exclude<AiRunStatus, "running">,
  now: Date,
  error?: string
) {
  await db
    .update(aiRun)
    .set({ error: error?.slice(0, 1000) ?? null, finishedAt: now, status })
    .where(and(eq(aiRun.id, runId), eq(aiRun.status, "running")));
}

/** Undoes one word's live AI output; it falls back to the one before, if any. */
export async function undoWord(db: Database, wordId: number, now: Date) {
  await db.batch([
    db
      .update(wordEnrichment)
      .set({ current: false, revertedAt: now })
      .where(
        and(eq(wordEnrichment.wordId, wordId), eq(wordEnrichment.current, true))
      ),
    db.run(sql`update ${wordEnrichment} set current = 1 where id = (
      select e.id from ${wordEnrichment} e
      where e.word_id = ${wordId} and e.reverted_at is null
      order by e.id desc limit 1)`),
  ]);
  return { wordId };
}

/**
 * Undoes a whole run: its words fall back to their previous AI output (or the
 * seed's), and its open flags are dismissed.
 */
export async function undoRun(db: Database, runId: number, now: Date) {
  await db.batch([
    db
      .update(wordEnrichment)
      .set({ current: false, revertedAt: now })
      .where(eq(wordEnrichment.runId, runId)),
    db.run(sql`update ${wordEnrichment} set current = 1 where id in (
      select max(e.id) from ${wordEnrichment} e
      where e.reverted_at is null
        and e.word_id in (select r.word_id from ${wordEnrichment} r where r.run_id = ${runId})
        and not exists (select 1 from ${wordEnrichment} c where c.word_id = e.word_id and c.current = 1)
      group by e.word_id)`),
    db
      .update(wordFlag)
      .set({ resolvedAt: now, status: "dismissed" })
      .where(and(eq(wordFlag.runId, runId), eq(wordFlag.status, "open"))),
    db.update(aiRun).set({ revertedAt: now }).where(eq(aiRun.id, runId)),
  ]);
  return { id: runId };
}

const runColumns = {
  applied: aiRun.applied,
  costUsd: aiRun.costUsd,
  createdAt: aiRun.createdAt,
  error: aiRun.error,
  estimateUsd: aiRun.estimateUsd,
  failed: aiRun.failed,
  finishedAt: aiRun.finishedAt,
  id: aiRun.id,
  inputTokens: aiRun.inputTokens,
  kind: aiRun.kind,
  model: aiRun.model,
  outputTokens: aiRun.outputTokens,
  revertedAt: aiRun.revertedAt,
  scope: aiRun.scope,
  status: aiRun.status,
  words: sql<number>`json_array_length(${aiRun.wordIds})`,
};

export async function listRuns(
  db: Database,
  input: { page: number; pageSize: number }
) {
  const [rows, [total]] = await db.batch([
    db
      .select(runColumns)
      .from(aiRun)
      .orderBy(desc(aiRun.id))
      .limit(input.pageSize)
      .offset(input.page * input.pageSize),
    db.select({ total: count() }).from(aiRun),
  ]);
  return { rows, total: total?.total ?? 0 };
}

export async function getRun(db: Database, runId: number) {
  const [run] = await db
    .select(runColumns)
    .from(aiRun)
    .where(eq(aiRun.id, runId));
  if (!run) {
    throw new ORPCError("NOT_FOUND");
  }
  return run;
}

/** A word's AI output, live first, then earlier runs. For the admin editor. */
export async function wordEnrichmentHistory(db: Database, wordId: number) {
  return await db
    .select({
      cardSentenceId: wordEnrichment.cardSentenceId,
      createdAt: wordEnrichment.createdAt,
      current: wordEnrichment.current,
      glosses: wordEnrichment.glosses,
      hiddenSentenceIds: wordEnrichment.hiddenSentenceIds,
      id: wordEnrichment.id,
      revertedAt: wordEnrichment.revertedAt,
      runId: wordEnrichment.runId,
      usageNote: wordEnrichment.usageNote,
    })
    .from(wordEnrichment)
    .where(eq(wordEnrichment.wordId, wordId))
    .orderBy(desc(wordEnrichment.current), desc(wordEnrichment.id))
    .limit(10);
}
