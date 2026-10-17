// Audits Check options on dev content: for a sample of words across parts of
// speech and frequency bands, picks options the way the API does (same part
// of speech, near in frequency, never the same meaning) and prints them, with
// the patterns worth a look marked.
//   pnpm dlx tsx@4.20.3 scripts/qa/distractors.ts [sample=200] > .scratch/distractors.txt
// Reads dev D1 through d1.sh, with the app's gloss (the AI's core sense
// first). Root-family exclusion is left out here.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  OPTION_COUNT,
  glossMeanings,
  pickOptions,
} from "../../packages/api/src/study/options.ts";
import type { OptionWord } from "../../packages/api/src/study/options.ts";
import { shortGloss } from "../../packages/content/src/index.ts";

const sample = Number(process.argv[2] ?? 200);
const d1 = join(dirname(fileURLToPath(import.meta.url)), "d1.sh");
const WINDOW = 1500;

interface Row extends OptionWord {
  pos: string;
}

const rows: Row[] = execFileSync(
  d1,
  [
    `select w.id, w.bare, w.pos, w.frequency_rank, (select coalesce((select json_extract(ae.glosses, '$."' || g.position || '"') from word_enrichment ae where ae.word_id = w.id and ae.current = 1), g.gloss) from sense g where g.word_id = w.id and not (g.gloss like '[%' and g.gloss like '%]') order by case (select json_extract(ae.sense_ranks, '$."' || g.position || '"') from word_enrichment ae where ae.word_id = w.id and ae.current = 1) when 'core' then 0 when 'rare' then 2 else 1 end, g.position limit 1) from word w where w.review = 'approved'`,
  ],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
)
  .trim()
  .split("\n")
  .map((line) => {
    const [id, bare, pos, rank, gloss] = line.split(" | ");
    return {
      bare: bare ?? "",
      frequencyRank: Number(rank),
      gloss: gloss && gloss !== "null" ? shortGloss(gloss) : null,
      id: Number(id),
      pos: pos ?? "",
    };
  });

const byPos = Map.groupBy(rows, (row) => row.pos);
// Every part of speech, spread over the frequency list.
const targets = rows
  .toSorted((a, b) => a.frequencyRank - b.frequencyRank)
  .filter(
    (_, index) => index % Math.max(1, Math.floor(rows.length / sample)) === 0
  );

const issues = new Map<string, number>();
const note = (kind: string) => issues.set(kind, (issues.get(kind) ?? 0) + 1);

for (const target of targets) {
  const pool = (byPos.get(target.pos) ?? [])
    .filter(
      (word) =>
        word.id !== target.id &&
        Math.abs(word.frequencyRank - target.frequencyRank) < WINDOW
    )
    .toSorted(
      (a, b) =>
        Math.abs(a.frequencyRank - target.frequencyRank) -
        Math.abs(b.frequencyRank - target.frequencyRank)
    )
    .slice(0, 40);
  const ids = pickOptions(target, pool, `audit:${target.id}`);
  const options = ids.map((id) => rows.find((row) => row.id === id));
  const marks: string[] = [];
  if (ids.length < OPTION_COUNT) {
    marks.push("FEW");
  }
  const target_ = glossMeanings(target.gloss);
  for (const option of options) {
    if (!option || option.id === target.id) {
      continue;
    }
    // A distractor whose meaning contains the target's word, or vice versa.
    const words = new Set(
      glossMeanings(option.gloss).flatMap((m) => m.split(" "))
    );
    if (target_.some((m) => m.split(" ").length === 1 && words.has(m))) {
      marks.push(`NEAR:${option.bare}`);
    }
    if ((option.gloss ?? "").length > 40) {
      marks.push(`LONG:${option.bare}`);
    }
  }
  if ((target.gloss ?? "").length > 40) {
    marks.push("LONG-TARGET");
  }
  for (const mark of marks) {
    note(mark.split(":")[0] ?? mark);
  }
  console.log(
    `${String(target.frequencyRank).padStart(5)} ${target.pos.padEnd(5)} ${target.bare} = ${target.gloss}`
  );
  console.log(
    `      ${options.map((o) => (o?.id === target.id ? `[${o.gloss}]` : o?.gloss)).join(" | ")}${marks.length > 0 ? `   << ${marks.join(" ")}` : ""}`
  );
}
console.log("\nsummary", targets.length, "words", Object.fromEntries(issues));
