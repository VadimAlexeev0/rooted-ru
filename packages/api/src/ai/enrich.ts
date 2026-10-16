import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { aiRun, wordEnrichment, wordFlag } from "@rooted-ru/db/schema/ai";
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

import { chunks } from "../study/plan";
import { costOf } from "./model";
import type { Chat, Usage } from "./model";
import { SYSTEM_PROMPT, enrichMessage, parseEnrichment } from "./prompt";
import type { EnrichInput, EnrichOutput } from "./prompt";

// Enrichment runs (plan M9, §8): pick the words, estimate the cost, then the
// Workflow calls `enrichBatch` once per batch. Output is applied straight
// away and every change can be undone, per word or per run.

/** Words per model call: small enough to answer well, big enough to share the prompt. */
export const BATCH_WORDS = 8;
/** Example sentences the model sees per word. */
export const MAX_SENTENCES = 8;
/** Words one run can cover. */
export const MAX_RUN_WORDS = 6000;

/** Tokens per word before any run has finished, from a 16-word trial with low thinking. */
const DEFAULT_PER_WORD: Usage = { inputTokens: 450, outputTokens: 1800 };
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

/** Tokens per word: the average of finished runs, or a default. */
async function tokensPerWord(db: Database): Promise<Usage & { basis: string }> {
  const [row] = await db
    .select({
      applied: sum(aiRun.applied).mapWith(Number),
      input: sum(aiRun.inputTokens).mapWith(Number),
      output: sum(aiRun.outputTokens).mapWith(Number),
    })
    .from(aiRun)
    .where(and(eq(aiRun.kind, "enrich"), gte(aiRun.applied, 1)));
  if (!row?.applied || row.applied < HISTORY_MIN_WORDS) {
    return { ...DEFAULT_PER_WORD, basis: "default" };
  }
  return {
    basis: "history",
    inputTokens: Math.ceil((row.input ?? 0) / row.applied),
    outputTokens: Math.ceil((row.output ?? 0) / row.applied),
  };
}

export async function estimateRun(db: Database, scope: AiRunScope) {
  const wordIds = await scopeWordIds(db, scope);
  const perWord = await tokensPerWord(db);
  const usage = {
    inputTokens: perWord.inputTokens * wordIds.length,
    outputTokens: perWord.outputTokens * wordIds.length,
  };
  return {
    basis: perWord.basis,
    estimateUsd: costOf(usage),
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
  input: {
    scope: AiRunScope;
    model: string;
    startedBy: string;
  }
) {
  const estimate = await estimateRun(db, input.scope);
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

/** What the model sees for each word, in the order given. */
export async function enrichInputs(
  db: Database,
  wordIds: number[]
): Promise<EnrichInput[]> {
  if (wordIds.length === 0) {
    return [];
  }
  const [words, senses, sentences] = await db.batch([
    db
      .select({
        aspect: word.aspect,
        editedAt: word.editedAt,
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
  ]);
  const byId = new Map(words.map((w) => [w.id, w]));
  const out: EnrichInput[] = [];
  for (const id of wordIds) {
    const w = byId.get(id);
    if (!w) {
      continue;
    }
    out.push({
      aspect: w.aspect,
      edited: w.editedAt !== null,
      gender: w.gender,
      id,
      lemma: w.lemma,
      pos: w.pos,
      senses: senses
        .filter((s) => s.wordId === id)
        .map((s) => ({
          gloss: s.gloss,
          labels: s.labels ?? [],
          position: s.position,
        })),
      sentences: sentences
        .filter((s) => s.wordId === id)
        .slice(0, MAX_SENTENCES)
        .map(({ en, id: sentenceId, ru }) => ({ en, id: sentenceId, ru })),
    });
  }
  return out;
}

/** Statements that make `output` the word's live AI output for this run. */
function applyStatements(
  db: Database,
  runId: number,
  output: EnrichOutput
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
      .values({
        cardSentenceId: output.cardSentenceId,
        glosses: output.glosses,
        hiddenSentenceIds: output.hiddenSentenceIds,
        runId,
        usageNote: output.usageNote,
        wordId: output.wordId,
      })
      .onConflictDoUpdate({
        set: {
          cardSentenceId: output.cardSentenceId,
          current: true,
          glosses: output.glosses,
          hiddenSentenceIds: output.hiddenSentenceIds,
          revertedAt: null,
          usageNote: output.usageNote,
        },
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

export interface BatchResult {
  applied: number;
  failed: number;
  usage: Usage;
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
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  }
  const result = await chat(SYSTEM_PROMPT, enrichMessage(inputs));
  const outputs = parseEnrichment(result.content, inputs);
  const failed = inputs.length - outputs.length;
  const statements = outputs.flatMap((output) =>
    applyStatements(db, runId, output)
  );
  const counters = db
    .update(aiRun)
    .set({
      // Counted from the rows, so a retried batch isn't counted twice.
      applied: sql`(select count(*) from ${wordEnrichment} where ${wordEnrichment.runId} = ${runId})`,
      costUsd: sql`${aiRun.costUsd} + ${costOf(result.usage)}`,
      failed: sql`${aiRun.failed} + ${failed}`,
      inputTokens: sql`${aiRun.inputTokens} + ${result.usage.inputTokens}`,
      outputTokens: sql`${aiRun.outputTokens} + ${result.usage.outputTokens}`,
    })
    .where(eq(aiRun.id, runId));
  statements.push(counters);
  for (const part of chunks(statements, 90)) {
    // oxlint-disable-next-line no-await-in-loop -- D1 batches are capped, so apply in order
    await db.batch(part as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  return { applied: outputs.length, failed, usage: result.usage };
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
