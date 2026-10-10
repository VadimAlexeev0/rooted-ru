import {
  glossTerms,
  russianKey,
  russianLatinKeys,
  stripStress,
  transliterate,
} from "@rooted-ru/content";

import type { Credit, SeedContent, SeedWord } from "./types";

// Turns content.json into SQL statements for D1.
//
// Rows are matched on natural keys (word slug, root and sentence source_ref,
// collection and tag slug), so re-seeding keeps database ids stable. A row an
// editor has changed (`edited_at` set) is never overwritten, and neither are
// its children. Review state is only ever set on insert, so an approval
// survives a re-seed.

export interface BuildOptions {
  /** Identifies this build; written to rows so stale ones can be found. */
  run: string;
  /** Approve everything pending except held words. For the dev stage only. */
  approve?: boolean;
  /** Upper bound on one statement's UTF-8 size. D1 allows 100 KB. */
  maxStatementBytes?: number;
}

type Value = string | number | boolean | null | undefined;

export function literal(value: Value): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "boolean") {
    return value ? "1" : "0";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError(`not a finite number: ${value}`);
    }
    return String(value);
  }
  return `'${value.replaceAll("'", "''")}'`;
}

const json = (value: unknown) => JSON.stringify(value);

const NOW = "cast(unixepoch('subsecond') * 1000 as integer)";

/**
 * Splits rows into multi-row statements under the size limit. `wrap` gets the
 * comma-separated VALUES tuples and returns the full statement.
 */
function chunked(
  rows: Value[][],
  wrap: (values: string) => string,
  maxBytes: number
): string[] {
  const statements: string[] = [];
  const encoder = new TextEncoder();
  const bytes = (text: string) => encoder.encode(text).length;
  let batch: string[] = [];
  let size = 0;
  const overhead = bytes(wrap(""));
  for (const row of rows) {
    const tuple = `(${row.map(literal).join(",")})`;
    const tupleBytes = bytes(tuple) + 1;
    if (batch.length > 0 && overhead + size + tupleBytes > maxBytes) {
      statements.push(wrap(batch.join(",")));
      batch = [];
      size = 0;
    }
    batch.push(tuple);
    size += tupleBytes;
  }
  if (batch.length > 0) {
    statements.push(wrap(batch.join(",")));
  }
  return statements;
}

function slugify(text: string): string {
  return transliterate(text)
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");
}

/**
 * Gives every word a stable, readable slug: "kniga", then "stat-noun" for a
 * second part of speech, then "zamok-2" for a second word with the same
 * spelling and part of speech. Words arrive in frequency order.
 */
export function assignSlugs(words: SeedWord[]): Map<string, string> {
  const slugs = new Map<string, string>();
  // Slug → part of speech of the word that took it.
  const taken = new Map<string, string>();
  for (const word of words) {
    const base = slugify(word.bare) || "word";
    let slug = base;
    const clash = taken.get(base);
    if (clash !== undefined && clash !== word.pos) {
      slug = `${base}-${word.pos}`;
    }
    let n = 2;
    while (taken.has(slug)) {
      slug = `${base}-${n}`;
      n += 1;
    }
    taken.set(slug, word.pos);
    slugs.set(word.key, slug);
  }
  return slugs;
}

export interface SearchRow {
  kind: "russian" | "latin" | "english";
  term: string;
  weight: number;
}

/** The search_term rows for one word; see packages/db search_term. */
export function searchTerms(word: SeedWord): SearchRow[] {
  const best = new Map<string, SearchRow>();
  const add = (kind: SearchRow["kind"], term: string, weight: number) => {
    if (!term) {
      return;
    }
    const id = `${kind}:${term}`;
    const existing = best.get(id);
    if (!existing || existing.weight > weight) {
      best.set(id, { kind, term, weight });
    }
  };
  add("russian", russianKey(word.lemma), 0);
  for (const form of word.forms) {
    add("russian", russianKey(form.form), 1);
  }
  for (const key of russianLatinKeys(word.lemma)) {
    add("latin", key, 0);
  }
  for (const [index, sense] of word.senses.slice(0, 4).entries()) {
    for (const term of glossTerms(sense.gloss)) {
      add("english", term, index === 0 ? 0 : 2);
    }
  }
  return [...best.values()].toSorted((a, b) =>
    `${a.kind}:${a.term}`.localeCompare(`${b.kind}:${b.term}`)
  );
}

export function buildSeedSql(
  content: SeedContent,
  credits: Credit[],
  options: BuildOptions
): string[] {
  const { run, approve = false, maxStatementBytes = 90_000 } = options;
  const out: string[] = [];
  const many = (rows: Value[][], wrap: (values: string) => string) => {
    out.push(...chunked(rows, wrap, maxStatementBytes));
  };
  const slugs = assignSlugs(content.words);
  const slugOf = (key: string) => {
    const slug = slugs.get(key);
    if (!slug) {
      throw new Error(`unknown word key: ${key}`);
    }
    return slug;
  };
  const runLit = literal(run);
  // Words this run may write: upserted by this run and not edited since.
  const seeded = (alias: string) =>
    `${alias}.seed_run = ${runLit} AND ${alias}.edited_at IS NULL`;

  // Sources and licences.
  many(
    credits.map((c, position) => [
      c.id,
      c.name,
      c.url,
      c.licence,
      c.licenceUrl,
      c.attribution,
      position,
    ]),
    (values) =>
      `INSERT INTO content_source (id, name, url, licence, licence_url, attribution, position) VALUES ${values} ON CONFLICT(id) DO UPDATE SET name = excluded.name, url = excluded.url, licence = excluded.licence, licence_url = excluded.licence_url, attribution = excluded.attribution, position = excluded.position;`
  );

  // Words.
  many(
    content.words.map((w) => [
      slugOf(w.key),
      w.lemma,
      w.bare,
      w.pos,
      w.gender,
      w.animate,
      w.aspect,
      w.frequencyRank,
      w.zipf,
      w.ipa,
      transliterate(w.lemma),
      w.heldReason,
      w.sourceRef,
      run,
    ]),
    (values) =>
      `INSERT INTO word (slug, lemma, bare, pos, gender, animate, aspect, frequency_rank, zipf, ipa, translit, held_reason, source_ref, seed_run, source_id, forms_source_id) SELECT column1, column2, column3, column4, column5, column6, column7, column8, column9, column10, column11, column12, column13, column14, 'enwiktionary', 'enwiktionary' FROM (VALUES ${values}) WHERE true ON CONFLICT(slug) DO UPDATE SET lemma = excluded.lemma, bare = excluded.bare, pos = excluded.pos, gender = excluded.gender, animate = excluded.animate, aspect = excluded.aspect, frequency_rank = excluded.frequency_rank, zipf = excluded.zipf, ipa = excluded.ipa, translit = excluded.translit, held_reason = excluded.held_reason, source_ref = excluded.source_ref, seed_run = excluded.seed_run, updated_at = ${NOW} WHERE word.edited_at IS NULL;`
  );

  // Children of the words this run wrote are replaced wholesale. Root links
  // keep their review state, so only pending ones are cleared.
  const runWords = `SELECT id FROM word w WHERE ${seeded("w")}`;
  for (const table of [
    "sense",
    "word_form",
    "word_relation",
    "word_tag",
    "search_term",
  ]) {
    out.push(`DELETE FROM ${table} WHERE word_id IN (${runWords});`);
  }
  out.push(
    `DELETE FROM word_root WHERE review = 'pending' AND word_id IN (${runWords});`
  );

  const join = `JOIN word w ON w.slug = v.column1 AND ${seeded("w")}`;
  many(
    content.words.flatMap((w) =>
      w.senses.map((s, position) => [
        slugOf(w.key),
        position,
        s.gloss,
        s.labels.length > 0 ? json(s.labels) : null,
      ])
    ),
    (values) =>
      `INSERT INTO sense (word_id, position, gloss, labels, source_id) SELECT w.id, v.column2, v.column3, v.column4, 'enwiktionary' FROM (VALUES ${values}) v ${join};`
  );
  many(
    content.words.flatMap((w) =>
      w.forms.map((f, position) => [
        slugOf(w.key),
        position,
        f.form,
        stripStress(f.form),
        json(f.tags),
      ])
    ),
    (values) =>
      `INSERT INTO word_form (word_id, position, form, bare, tags) SELECT w.id, v.column2, v.column3, v.column4, v.column5 FROM (VALUES ${values}) v ${join};`
  );
  many(
    content.words.flatMap((w) =>
      w.relations.map((r) => [slugOf(w.key), slugOf(r.word), r.kind])
    ),
    (values) =>
      `INSERT INTO word_relation (word_id, related_word_id, kind, source_id) SELECT w.id, r.id, v.column3, 'enwiktionary' FROM (VALUES ${values}) v ${join} JOIN word r ON r.slug = v.column2;`
  );
  many(
    content.words.flatMap((w) =>
      searchTerms(w).map((t) => [slugOf(w.key), t.kind, t.term, t.weight])
    ),
    (values) =>
      `INSERT INTO search_term (word_id, kind, term, weight) SELECT w.id, v.column2, v.column3, v.column4 FROM (VALUES ${values}) v ${join};`
  );

  // Topic tags.
  many(
    content.tags.map((t) => [t.slug, t.label]),
    (values) =>
      `INSERT INTO tag (slug, label) VALUES ${values} ON CONFLICT(slug) DO UPDATE SET label = excluded.label;`
  );
  const tagSlug = new Map(content.tags.map((t) => [t.label, t.slug]));
  many(
    content.words.flatMap((w) =>
      w.topics.flatMap((topic) => {
        const slug = tagSlug.get(topic);
        return slug ? [[slugOf(w.key), slug]] : [];
      })
    ),
    (values) =>
      `INSERT INTO word_tag (word_id, tag_id) SELECT w.id, t.id FROM (VALUES ${values}) v ${join} JOIN tag t ON t.slug = v.column2;`
  );

  // Roots and root links.
  many(
    content.roots.map((r) => [
      r.ref,
      r.alternants[0] ?? r.ref,
      json(r.alternants),
    ]),
    (values) =>
      `INSERT INTO root (source_ref, root, alternants, source_id) SELECT column1, column2, column3, 'ruwiktionary' FROM (VALUES ${values}) WHERE true ON CONFLICT(source_ref) DO UPDATE SET root = excluded.root, alternants = excluded.alternants, updated_at = ${NOW} WHERE root.edited_at IS NULL;`
  );
  many(
    content.words.flatMap((w) =>
      w.roots.map((ref, position) => [slugOf(w.key), ref, position])
    ),
    (values) =>
      `INSERT INTO word_root (word_id, root_id, position, source_id) SELECT w.id, r.id, v.column3, 'ruwiktionary' FROM (VALUES ${values}) v ${join} JOIN root r ON r.source_ref = v.column2 WHERE true ON CONFLICT DO NOTHING;`
  );

  // Sentences: Tatoeba pairs and Wiktionary usage examples.
  const sentenceRows: Value[][] = [];
  const sentenceWords: Value[][] = [];
  for (const s of content.sentences) {
    sentenceRows.push([
      s.ref,
      s.ru,
      s.en,
      s.author,
      s.maxRank,
      s.tokens,
      "tatoeba",
    ]);
    for (const link of s.words) {
      sentenceWords.push([s.ref, slugOf(link.word), link.position, null]);
    }
  }
  for (const w of content.words) {
    for (const [index, example] of w.examples.entries()) {
      const ref = `enwiktionary:${slugOf(w.key)}:${index}`;
      const tokens = example.ru.split(/\s+/u).filter(Boolean).length;
      sentenceRows.push([
        ref,
        example.ru,
        example.en,
        null,
        null,
        tokens,
        "enwiktionary",
      ]);
      sentenceWords.push([ref, slugOf(w.key), 0, example.sense]);
    }
  }
  many(
    sentenceRows.map((row) => [...row, run]),
    (values) =>
      `INSERT INTO sentence (source_ref, ru, en, author, max_rank, token_count, source_id, seed_run) SELECT column1, column2, column3, column4, column5, column6, column7, column8 FROM (VALUES ${values}) WHERE true ON CONFLICT(source_ref) DO UPDATE SET ru = excluded.ru, en = excluded.en, author = excluded.author, max_rank = excluded.max_rank, token_count = excluded.token_count, seed_run = excluded.seed_run, updated_at = ${NOW} WHERE sentence.edited_at IS NULL;`
  );
  out.push(
    `DELETE FROM sentence_word WHERE sentence_id IN (SELECT id FROM sentence s WHERE ${seeded("s")});`
  );
  many(
    sentenceWords,
    (values) =>
      `INSERT INTO sentence_word (sentence_id, word_id, position, sense_id) SELECT s.id, w.id, v.column3, n.id FROM (VALUES ${values}) v JOIN sentence s ON s.source_ref = v.column1 AND ${seeded("s")} JOIN word w ON w.slug = v.column2 LEFT JOIN sense n ON n.word_id = w.id AND n.position = v.column4 WHERE true ON CONFLICT DO NOTHING;`
  );

  // Draft Explore sets from topic categories.
  many(
    content.collections.map((c, position) => [c.slug, c.title, position]),
    (values) =>
      `INSERT INTO collection (slug, title, position, kind, source_id) SELECT column1, column2, column3, 'theme', 'enwiktionary' FROM (VALUES ${values}) WHERE true ON CONFLICT(slug) DO UPDATE SET title = excluded.title, position = excluded.position, updated_at = ${NOW} WHERE collection.edited_at IS NULL;`
  );
  const seededSets = content.collections.map((c) => literal(c.slug)).join(",");
  if (seededSets) {
    out.push(
      `DELETE FROM collection_word WHERE collection_id IN (SELECT id FROM collection WHERE edited_at IS NULL AND slug IN (${seededSets}));`
    );
  }
  many(
    content.collections.flatMap((c) =>
      c.words.map((key, position) => [c.slug, slugOf(key), position])
    ),
    (values) =>
      `INSERT INTO collection_word (collection_id, word_id, position) SELECT c.id, w.id, v.column3 FROM (VALUES ${values}) v JOIN collection c ON c.slug = v.column1 AND c.edited_at IS NULL JOIN word w ON w.slug = v.column2;`
  );

  // Words and sentences an earlier build wrote but this one didn't are
  // withdrawn unless someone has already reviewed or edited them.
  out.push(
    `UPDATE word SET review = 'rejected', held_reason = 'not-in-seed', updated_at = ${NOW} WHERE edited_at IS NULL AND review = 'pending' AND seed_run IS NOT ${runLit};`,
    `UPDATE sentence SET review = 'rejected', updated_at = ${NOW} WHERE edited_at IS NULL AND review = 'pending' AND seed_run IS NOT ${runLit};`
  );

  if (approve) {
    out.push(
      "UPDATE word SET review = 'approved' WHERE review = 'pending' AND held_reason IS NULL;",
      "UPDATE root SET review = 'approved' WHERE review = 'pending';",
      "UPDATE word_root SET review = 'approved' WHERE review = 'pending';",
      "UPDATE sentence SET review = 'approved' WHERE review = 'pending';",
      "UPDATE collection SET review = 'approved' WHERE review = 'pending';"
    );
  }
  return out;
}
