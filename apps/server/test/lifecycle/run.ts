import type { Database } from "@rooted-ru/db";
import { createDb } from "@rooted-ru/db";
import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env } from "cloudflare:workers";

import { checkDay } from "./invariants";
import type { DaySnapshot } from "./invariants";
import { runLearner } from "./learner";
import type { LearnerRun, Persona } from "./learner";
import { renderReport } from "./report";

/** Marks the report line a lifecycle run prints for the reporter to save. */
export const REPORT_MARK = "LIFECYCLE_REPORT ";

const VOCABULARY = 3000;

/** Deterministic, mutually unlike spellings for the synthetic words. */
function bareOf(index: number): string {
  const letters = "бвгджзклмнпрстфхцчшщ";
  const vowels = "аеиоуыэюя";
  let seed = index + 101;
  let out = "";
  for (let n = 0; n < 4; n += 1) {
    seed = (seed * 48_271) % 2_147_483_647;
    out += letters[seed % letters.length];
    out += vowels[Math.floor(seed / 97) % vowels.length];
  }
  return `${out}${index}`;
}

let seeded: Promise<void> | null = null;

/**
 * The small real fixture (which also brings the content sources), then
 * approved synthetic nouns ranked 1 to 3,000, each with one meaning.
 */
export function seedVocabulary(): Promise<void> {
  seeded ??= (async () => {
    const fixture = buildSeedSql(fixtureContent(), credits, {
      approve: true,
      run: "test",
    });
    await env.DB.batch(fixture.map((statement) => env.DB.prepare(statement)));
    const statements = Array.from({ length: VOCABULARY }, (_, index) => {
      const bare = bareOf(index);
      return env.DB.prepare(
        "insert or ignore into word (slug, lemma, bare, pos, frequency_rank, translit, review, source_id, forms_source_id) values (?, ?, ?, 'noun', ?, ?, 'approved', 'enwiktionary', 'enwiktionary')"
      ).bind(`life-${index}`, bare, bare, index + 1, `life${index}`);
    });
    for (let index = 0; index < statements.length; index += 500) {
      // oxlint-disable-next-line no-await-in-loop -- D1 batches stay small
      await env.DB.batch(statements.slice(index, index + 500));
    }
    await env.DB.prepare(
      "insert or ignore into sense (word_id, position, gloss, source_id) select id, 0, 'meaning ' || id, 'enwiktionary' from word where slug like 'life-%'"
    ).run();
  })();
  return seeded;
}

export interface PersonaResult {
  persona: Persona;
  run: LearnerRun;
  days: DaySnapshot[];
  /** Every problem, day-stamped, from studying and from the daily checks. */
  problems: string[];
}

/** Runs a persona's days with the daily checks, and prints its report. */
export async function runPersona(
  persona: Persona,
  { report = true }: { report?: boolean } = {}
): Promise<PersonaResult> {
  await seedVocabulary();
  const db: Database = createDb(env);
  const days: DaySnapshot[] = [];
  const run = await runLearner(db, persona, {
    endOfDay: async (context) => {
      days.push(await checkDay(db, context));
    },
  });
  const problems = [
    ...run.problems,
    ...days.flatMap((d) =>
      d.problems.map((p) => `day ${d.day} (${d.date}): ${p}`)
    ),
  ];
  const result = { days, persona, problems, run };
  if (report) {
    console.log(
      REPORT_MARK +
        JSON.stringify({ markdown: renderReport(result), name: persona.name })
    );
  }
  return result;
}
