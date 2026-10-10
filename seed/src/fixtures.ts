// A tiny content.json for tests: enough to exercise slugs, homographs, aspect
// pairs, roots, sentences and collections without the real snapshots.

import type { SeedContent, SeedWord } from "./types";

function word(
  partial: Partial<SeedWord> & Pick<SeedWord, "lemma" | "pos">
): SeedWord {
  const bare = partial.lemma.replaceAll("́", "");
  return {
    animate: null,
    aspect: null,
    bare,
    examples: [],
    forms: [],
    frequencyRank: 1,
    gender: null,
    heldReason: null,
    ipa: null,
    key: `${bare}|${partial.pos}|${partial.lemma}`,
    relations: [],
    roots: [],
    senses: [{ gloss: bare, labels: [] }],
    sourceRef: `${bare}#${partial.pos}`,
    topics: [],
    zipf: null,
    ...partial,
  };
}

export function fixtureContent(): SeedContent {
  const kniga = word({
    animate: false,
    examples: [{ en: "I'm reading a book.", ru: "Я чита́ю кни́гу.", sense: 0 }],
    forms: [
      { form: "кни́га", tags: ["nominative", "singular"] },
      { form: "кни́ги", tags: ["genitive", "singular"] },
      { form: "кни́гу", tags: ["accusative", "singular"] },
    ],
    frequencyRank: 120,
    gender: "feminine",
    lemma: "кни́га",
    pos: "noun",
    senses: [{ gloss: "book", labels: [] }],
    topics: ["Books"],
    zipf: 5.1,
  });
  const chitat = word({
    aspect: "imperfective",
    forms: [
      { form: "чита́ть", tags: ["imperfective", "infinitive"] },
      { form: "чита́ю", tags: ["first-person", "present", "singular"] },
    ],
    frequencyRank: 300,
    lemma: "чита́ть",
    pos: "verb",
    senses: [
      { gloss: "to read", labels: [] },
      { gloss: "to lecture, to give a lecture", labels: ["intransitive"] },
    ],
  });
  const prochitat = word({
    aspect: "perfective",
    frequencyRank: 900,
    lemma: "прочита́ть",
    pos: "verb",
    senses: [{ gloss: "to read (through)", labels: [] }],
  });
  const vykhod = word({
    animate: false,
    frequencyRank: 700,
    gender: "masculine",
    lemma: "вы́ход",
    pos: "noun",
    roots: ["родств:ход-хож"],
    senses: [{ gloss: "exit, way out", labels: [] }],
  });
  const khodit = word({
    aspect: "imperfective",
    frequencyRank: 400,
    lemma: "ходи́ть",
    pos: "verb",
    roots: ["родств:ход-хож"],
    senses: [{ gloss: "to walk, to go", labels: [] }],
  });
  const zamokCastle = word({
    frequencyRank: 2000,
    gender: "masculine",
    lemma: "за́мок",
    pos: "noun",
    senses: [{ gloss: "castle", labels: [] }],
    topics: ["Buildings"],
  });
  const zamokLock = word({
    frequencyRank: 2000,
    gender: "masculine",
    lemma: "замо́к",
    pos: "noun",
    senses: [{ gloss: "lock", labels: [] }],
  });
  const moskva = word({
    frequencyRank: 150,
    gender: "feminine",
    heldReason: "proper-noun",
    lemma: "Москва́",
    pos: "noun",
    senses: [{ gloss: "Moscow", labels: [] }],
  });
  chitat.relations = [{ kind: "aspect_partner", word: prochitat.key }];
  prochitat.relations = [{ kind: "aspect_partner", word: chitat.key }];

  return {
    collections: [
      {
        slug: "books",
        title: "Books",
        words: [kniga.key, chitat.key, prochitat.key],
      },
    ],
    roots: [{ alternants: ["ход", "хож", "хаж"], ref: "родств:ход-хож" }],
    sentences: [
      {
        author: "someone",
        en: "Where is the exit?",
        maxRank: 700,
        ref: "tatoeba:1-2",
        ru: "Где вы́ход?",
        tokens: 2,
        words: [{ position: 1, word: vykhod.key }],
      },
    ],
    snapshots: {},
    tags: [
      { label: "Books", slug: "books" },
      { label: "Buildings", slug: "buildings" },
    ],
    words: [
      kniga,
      moskva,
      chitat,
      khodit,
      vykhod,
      prochitat,
      zamokCastle,
      zamokLock,
    ],
  };
}
