// The shape of seed/build/content.json, written by scripts/build_content.py.
// Words, roots and sentences refer to each other by `key` / `ref`, never by
// database id; the SQL builder resolves those to rows by slug and source_ref.

import type { Aspect, Gender, PartOfSpeech } from "@rooted-ru/content";

export interface SeedSense {
  gloss: string;
  labels: string[];
}

export interface SeedForm {
  form: string;
  tags: string[];
}

export interface SeedExample {
  en: string;
  ru: string;
  /** Index into the word's senses. */
  sense: number;
}

export type SeedRelationKind =
  | "aspect_partner"
  | "derived"
  | "related"
  | "synonym"
  | "antonym";

export interface SeedWord {
  animate: boolean | null;
  aspect: Aspect | null;
  bare: string;
  examples: SeedExample[];
  forms: SeedForm[];
  frequencyRank: number;
  gender: Gender | null;
  heldReason: string | null;
  ipa: string | null;
  /** Unique within one build: "<russian key>|<pos>|<stressed lemma>". */
  key: string;
  lemma: string;
  pos: PartOfSpeech;
  relations: { kind: SeedRelationKind; word: string }[];
  /** Root refs, see SeedRoot.ref. */
  roots: string[];
  senses: SeedSense[];
  sourceRef: string;
  topics: string[];
  zipf: number | null;
}

export interface SeedRoot {
  alternants: string[];
  /** "родств:ход-хож" for a ru.wiktionary family, "морфо:ход" otherwise. */
  ref: string;
}

export interface SeedSentence {
  author: string | null;
  en: string;
  maxRank: number;
  /** "tatoeba:<ru id>-<en id>". */
  ref: string;
  ru: string;
  tokens: number;
  words: { position: number; word: string }[];
}

export interface SeedTag {
  label: string;
  slug: string;
}

export interface SeedCollection {
  slug: string;
  title: string;
  words: string[];
}

export interface SeedContent {
  collections: SeedCollection[];
  roots: SeedRoot[];
  sentences: SeedSentence[];
  /** sha256 of each pinned snapshot the build read. */
  snapshots: Record<string, string | null>;
  tags: SeedTag[];
  words: SeedWord[];
}

export interface Credit {
  attribution: string;
  id: string;
  licence: string;
  licenceUrl: string | null;
  name: string;
  url: string;
}
