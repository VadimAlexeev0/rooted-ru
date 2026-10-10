// Coarse parts of speech, shared by the seed, the database and the clients.
export const PARTS_OF_SPEECH = [
  "noun",
  "verb",
  "adj",
  "adv",
  "pron",
  "num",
  "prep",
  "conj",
  "part",
  "intj",
  "pred",
  "phrase",
] as const;
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number];

export const PART_OF_SPEECH_LABELS: Record<PartOfSpeech, string> = {
  adj: "adjective",
  adv: "adverb",
  conj: "conjunction",
  intj: "interjection",
  noun: "noun",
  num: "numeral",
  part: "particle",
  phrase: "phrase",
  pred: "predicative",
  prep: "preposition",
  pron: "pronoun",
  verb: "verb",
};

export const GENDERS = ["masculine", "feminine", "neuter", "common"] as const;
export type Gender = (typeof GENDERS)[number];

export const ASPECTS = ["imperfective", "perfective", "biaspectual"] as const;
export type Aspect = (typeof ASPECTS)[number];

export const CASES = [
  "nominative",
  "genitive",
  "dative",
  "accusative",
  "instrumental",
  "prepositional",
] as const;
export type Case = (typeof CASES)[number];

/** Small-caps labels for the line under a headword, e.g. "noun · fem". */
export const SHORT_LABELS: Record<Aspect | Gender, string> = {
  biaspectual: "impf & pf",
  common: "m & f",
  feminine: "fem",
  imperfective: "impf",
  masculine: "masc",
  neuter: "neut",
  perfective: "pf",
};
