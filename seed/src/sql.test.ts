import type { DatabaseSync } from "node:sqlite";

import { searchTerms } from "@rooted-ru/content";
import { describe, expect, it } from "vitest";

import { credits } from "./credits";
import { fixtureContent } from "./fixtures";
import { assignSlugs, buildSeedSql, literal } from "./sql";
import { migratedDb } from "./sqlite";

function seed(db: DatabaseSync, run: string, approve = false) {
  for (const statement of buildSeedSql(fixtureContent(), credits, {
    approve,
    run,
  })) {
    db.exec(statement);
  }
}

const all = (db: DatabaseSync, query: string) => db.prepare(query).all();
const one = (db: DatabaseSync, query: string) => db.prepare(query).get();

describe("literal", () => {
  it("escapes quotes and maps null and booleans", () => {
    expect(literal("it's")).toBe("'it''s'");
    expect(literal(null)).toBe("NULL");
    expect(literal(true)).toBe("1");
    expect(literal(2.5)).toBe("2.5");
  });
});

describe("assignSlugs", () => {
  it("gives homographs readable, distinct slugs", () => {
    const { words } = fixtureContent();
    const slugs = assignSlugs(words);
    expect(words.map((w) => slugs.get(w.key))).toEqual([
      "kniga",
      "moskva",
      "chitat",
      "khodit",
      "vykhod",
      "prochitat",
      "zamok",
      "zamok-2",
    ]);
  });

  it("gives the bare slug to the commonest homograph", () => {
    const [castle, lock] = fixtureContent().words.filter((w) =>
      w.bare.startsWith("замок")
    );
    if (!(castle && lock)) {
      throw new Error("fixture lost its homographs");
    }
    const slugs = assignSlugs([castle, { ...lock, frequencyRank: 900 }]);
    expect(slugs.get(lock.key)).toBe("zamok");
    expect(slugs.get(castle.key)).toBe("zamok-2");
  });
});

describe("searchTerms", () => {
  it("indexes the lemma, forms, romanisation and glosses", () => {
    const chitat = fixtureContent().words.find((w) => w.bare === "читать");
    if (!chitat) {
      throw new Error("fixture is missing читать");
    }
    const terms = searchTerms(chitat);
    expect(terms).toContainEqual({
      kind: "russian",
      term: "читать",
      weight: 0,
    });
    expect(terms).toContainEqual({ kind: "russian", term: "читаю", weight: 1 });
    expect(terms).toContainEqual({ kind: "latin", term: "citat", weight: 0 });
    expect(terms).toContainEqual({ kind: "english", term: "read", weight: 0 });
    expect(terms).toContainEqual({
      kind: "english",
      term: "give a lecture",
      weight: 2,
    });
  });
});

describe("buildSeedSql", () => {
  it("loads into the migrated schema", () => {
    const db = migratedDb();
    seed(db, "run-1");
    expect(one(db, "SELECT count(*) AS n FROM word")).toEqual({ n: 8 });
    expect(
      one(db, "SELECT lemma, gender, review FROM word WHERE slug = 'kniga'")
    ).toEqual({ gender: "feminine", lemma: "кни́га", review: "pending" });
    expect(
      all(
        db,
        "SELECT w.slug, r.slug AS partner FROM word_relation x JOIN word w ON w.id = x.word_id JOIN word r ON r.id = x.related_word_id WHERE x.kind = 'aspect_partner' ORDER BY w.slug"
      )
    ).toEqual([
      { partner: "prochitat", slug: "chitat" },
      { partner: "chitat", slug: "prochitat" },
    ]);
    expect(
      all(
        db,
        "SELECT w.slug FROM word_root x JOIN word w ON w.id = x.word_id JOIN root r ON r.id = x.root_id WHERE r.root = 'ход' ORDER BY w.slug"
      )
    ).toEqual([{ slug: "khodit" }, { slug: "vykhod" }]);
    expect(
      all(
        db,
        "SELECT s.ru, n.gloss FROM sentence_word x JOIN sentence s ON s.id = x.sentence_id LEFT JOIN sense n ON n.id = x.sense_id JOIN word w ON w.id = x.word_id WHERE w.slug = 'kniga'"
      )
    ).toEqual([{ gloss: "book", ru: "Я чита́ю кни́гу." }]);
    expect(
      one(
        db,
        "SELECT count(*) AS n FROM collection_word x JOIN collection c ON c.id = x.collection_id WHERE c.slug = 'books'"
      )
    ).toEqual({ n: 3 });
  });

  it("keeps ids and reviews across re-seeds and never overwrites edits", () => {
    const db = migratedDb();
    seed(db, "run-1", true);
    const before = one(db, "SELECT id, review FROM word WHERE slug = 'kniga'");
    expect(before).toMatchObject({ review: "approved" });
    expect(one(db, "SELECT review FROM word WHERE slug = 'moskva'")).toEqual({
      review: "pending",
    });

    db.exec(
      "UPDATE word SET lemma = 'кни́жища', edited_at = 1 WHERE slug = 'kniga';"
    );
    db.exec(
      "DELETE FROM sense WHERE word_id = (SELECT id FROM word WHERE slug = 'kniga');"
    );
    seed(db, "run-2");

    expect(one(db, "SELECT id, review FROM word WHERE slug = 'kniga'")).toEqual(
      before
    );
    expect(one(db, "SELECT lemma FROM word WHERE slug = 'kniga'")).toEqual({
      lemma: "кни́жища",
    });
    expect(
      one(
        db,
        "SELECT count(*) AS n FROM sense WHERE word_id = (SELECT id FROM word WHERE slug = 'kniga')"
      )
    ).toEqual({ n: 0 });
    expect(
      one(
        db,
        "SELECT count(*) AS n FROM sense WHERE word_id = (SELECT id FROM word WHERE slug = 'chitat')"
      )
    ).toEqual({ n: 2 });
  });

  it("retires AI output when a slug moves to another entry", () => {
    const db = migratedDb();
    seed(db, "run-1", true);
    // Every required column gets a stand-in, so the test outlives schema changes.
    const filler = (table: string, given: Record<string, string>) => {
      const columns = all(
        db,
        `SELECT name, type FROM pragma_table_info('${table}') WHERE "notnull" = 1 AND dflt_value IS NULL AND pk = 0`
      ) as { name: string; type: string }[];
      const values = { ...given };
      for (const { name, type } of columns) {
        values[name] ??= type === "INTEGER" ? "0" : "'[]'";
      }
      return {
        names: Object.keys(values).join(", "),
        values: Object.values(values).join(", "),
      };
    };
    const run = filler("ai_run", {});
    db.exec(`INSERT INTO ai_run (${run.names}) VALUES (${run.values});`);
    const enrichment = filler("word_enrichment", {
      run_id: "r.id",
      word_id: "w.id",
    });
    db.exec(
      `INSERT INTO word_enrichment (${enrichment.names}) SELECT ${enrichment.values} FROM ai_run r, word w WHERE w.slug IN ('kniga', 'chitat');`
    );
    const content = fixtureContent();
    const kniga = content.words.find((w) => w.bare === "книга");
    if (kniga) {
      kniga.sourceRef = "книга#noun-2";
    }
    for (const statement of buildSeedSql(content, credits, { run: "run-2" })) {
      db.exec(statement);
    }
    expect(
      all(
        db,
        "SELECT w.slug, e.current FROM word_enrichment e JOIN word w ON w.id = e.word_id ORDER BY w.slug"
      )
    ).toEqual([
      { current: 1, slug: "chitat" },
      { current: 0, slug: "kniga" },
    ]);
  });

  it("withdraws pending words that a later build drops", () => {
    const db = migratedDb();
    seed(db, "run-1");
    const content = fixtureContent();
    content.words = content.words.filter((w) => w.bare !== "замок");
    content.collections = [];
    for (const statement of buildSeedSql(content, credits, { run: "run-2" })) {
      db.exec(statement);
    }
    expect(
      all(
        db,
        "SELECT slug, review, held_reason FROM word WHERE bare = 'замок' ORDER BY slug"
      )
    ).toEqual([
      { held_reason: "not-in-seed", review: "rejected", slug: "zamok" },
      { held_reason: "not-in-seed", review: "rejected", slug: "zamok-2" },
    ]);
  });

  it("keeps every statement under the size limit", () => {
    const statements = buildSeedSql(fixtureContent(), credits, {
      maxStatementBytes: 260,
      run: "run-1",
    });
    const db = migratedDb();
    for (const statement of statements) {
      db.exec(statement);
    }
    const inserts = statements.filter((s) =>
      s.startsWith("INSERT INTO word_form")
    );
    expect(inserts.length).toBeGreaterThan(1);
    expect(one(db, "SELECT count(*) AS n FROM word_form")).toEqual({ n: 5 });
  });
});
