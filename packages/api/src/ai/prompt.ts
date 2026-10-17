import {
  foldYo,
  isGrammarHeading,
  stripStress,
  syllableCount,
  unstressMonosyllables,
} from "@rooted-ru/content";
import { MODEL_FLAG_KINDS } from "@rooted-ru/db/schema/ai";
import type { WordFlagKind } from "@rooted-ru/db/schema/ai";
import { z } from "zod";

// The enrichment prompt and the checks its answer has to pass (plan §8, M9).
// Pure: the model call and the database live in ./enrich.

/** What the model sees for one word. */
export interface EnrichInput {
  id: number;
  /** Stressed lemma, "за́мок". */
  lemma: string;
  pos: string;
  gender: string | null;
  aspect: string | null;
  /** Rank in the frequency list, 1 for the most common word. */
  frequencyRank: number;
  /** Stressed lemmas of the word's aspect partners, which the app already shows. */
  aspectPartners: string[];
  /** The seed's senses in order, keyed by position. */
  senses: { position: number; gloss: string; labels: string[] }[];
  /** Stressed inflected forms, so examples can copy them. */
  forms: { form: string; tags: string[] }[];
  /** Other entries with the same spelling, so their meanings aren't flagged as missing here. */
  others: { lemma: string; pos: string; gloss: string }[];
  sentences: { id: number; ru: string; en: string }[];
}

export interface EnrichOutput {
  wordId: number;
  /** Learner glosses by sense position; empty when glosses are kept. */
  glosses: Record<string, string>;
  /** How much each glossed sense matters to a learner, by sense position. */
  senseRanks: Record<string, SenseRank>;
  cefr: Cefr | null;
  cardSentenceId: number | null;
  hiddenSentenceIds: number[];
  usageNote: string | null;
  /** Case and preposition patterns, "помога́ть кому́ (+ dative)". */
  government: string[];
  collocations: { ru: string; en: string }[];
  /** An AI-written example, only when no given sentence makes a card. Unreviewed. */
  draftSentence: { ru: string; en: string } | null;
  /** Lemmas learners confuse with this word; enrich keeps only ones in the dictionary. */
  confusables: { lemma: string; note: string }[];
  themes: Theme[];
  situations: Situation[];
  register: Register | null;
  emoji: string | null;
  /** Looks and means like an English word (телефо́н). */
  cognate: boolean;
  /** One sentence on an English look-alike with another meaning (магази́н). */
  falseFriend: string | null;
  flags: { kind: WordFlagKind; note: string }[];
}

export const SENSE_RANKS = ["core", "useful", "rare"] as const;
export type SenseRank = (typeof SENSE_RANKS)[number];
export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type Cefr = (typeof CEFR_LEVELS)[number];

/**
 * Topics a word can belong to, for themed word sets. The seed's collections
 * (seed/scripts/build_content.py) map onto these; grammar sets (pronouns,
 * prepositions, question words) are built from part of speech instead.
 */
export const THEMES = [
  {
    description: "relatives, marriage, children, the home life of a family",
    slug: "family",
  },
  {
    description: "friendship, love, dating and how people get on",
    slug: "relationships",
  },
  { description: "age, looks, character and personality", slug: "people" },
  { description: "parts of the body and what the body does", slug: "body" },
  { description: "illness, injury, medicine and doctors", slug: "health" },
  { description: "emotions and moods", slug: "feelings" },
  {
    description: "thinking, memory, knowledge, opinions and beliefs",
    slug: "mind",
  },
  {
    description: "rooms, furniture, household things and housework",
    slug: "home",
  },
  { description: "food, drink, cooking and meals", slug: "food-and-drink" },
  { description: "clothes, shoes and accessories", slug: "clothing" },
  {
    description: "buying, prices, money and paying",
    slug: "shopping-and-money",
  },
  {
    description:
      "everyday actions like waking up, washing, commuting and sleeping",
    slug: "daily-routine",
  },
  {
    description: "the clock, days, months, seasons and how often",
    slug: "time",
  },
  {
    description: "numbers, amounts and measurement",
    slug: "numbers-and-quantities",
  },
  { description: "colours, shapes and patterns", slug: "colours-and-shapes" },
  {
    description: "places and buildings in a town, streets and services",
    slug: "city",
  },
  {
    description: "vehicles, roads, driving and public transport",
    slug: "transport",
  },
  { description: "holidays, tourism, hotels and luggage", slug: "travel" },
  {
    description: "countries, peoples and nationalities",
    slug: "countries-and-nationalities",
  },
  { description: "landscape, plants and the environment", slug: "nature" },
  { description: "weather and climate", slug: "weather" },
  { description: "animals, birds, fish, insects and pets", slug: "animals" },
  { description: "occupations and the workplace", slug: "jobs" },
  {
    description: "companies, trade, finance and industry",
    slug: "business-and-economy",
  },
  { description: "school, university, studying and exams", slug: "education" },
  { description: "the sciences, maths and research", slug: "science" },
  {
    description: "computers, the internet, phones and machines",
    slug: "technology",
  },
  {
    description: "talking, writing, messages and calls",
    slug: "communication",
  },
  {
    description: "newspapers, television, journalism and social media",
    slug: "media-and-news",
  },
  { description: "languages, words, grammar and speech", slug: "language" },
  { description: "art, literature, film and theatre", slug: "arts" },
  { description: "music, singing and instruments", slug: "music" },
  { description: "sports, fitness and competitions", slug: "sport" },
  { description: "free time, games and hobbies", slug: "hobbies-and-games" },
  {
    description: "holidays, festivals, parties and gifts",
    slug: "celebrations",
  },
  { description: "faith, worship and the church", slug: "religion" },
  { description: "history and the past", slug: "history" },
  {
    description: "government, the state, elections and parties",
    slug: "politics",
  },
  { description: "law, police, courts and crime", slug: "law-and-crime" },
  { description: "war, the army and weapons", slug: "war-and-military" },
  {
    description: "social issues, class, community and customs",
    slug: "society",
  },
  {
    description: "sex, desire and the body in a sexual sense",
    slug: "sex-and-intimacy",
  },
  {
    description: "accidents, disasters, danger and rescue",
    slug: "emergencies-and-safety",
  },
] as const;
export type Theme = (typeof THEMES)[number]["slug"];
const THEMES_SLUGS: readonly string[] = THEMES.map((item) => item.slug);

/** Everyday situations a learner prepares for, for practical starter sets. */
export const SITUATIONS = [
  {
    description:
      "greetings, introductions, saying who you are and where you're from",
    slug: "meeting-people",
  },
  {
    description: "chatting about the weather, family, work and hobbies",
    slug: "small-talk",
  },
  {
    description: "inviting, arranging to meet, agreeing times and places",
    slug: "making-plans",
  },
  {
    description: "cafés and restaurants: ordering, the menu, paying the bill",
    slug: "eating-out",
  },
  {
    description: "shops and markets: asking for things, prices, sizes, paying",
    slug: "shopping",
  },
  {
    description: "describing symptoms, appointments, the pharmacy",
    slug: "at-the-doctor",
  },
  { description: "finding your way around a town", slug: "asking-directions" },
  {
    description: "buses, the metro, trains, taxis and tickets",
    slug: "public-transport",
  },
  {
    description: "stations, airports, luggage, passports and borders",
    slug: "travelling",
  },
  {
    description: "booking, checking in, the room and its problems",
    slug: "at-a-hotel",
  },
  { description: "calls, texts and messaging apps", slug: "on-the-phone" },
  {
    description: "colleagues, meetings, emails and job interviews",
    slug: "at-work",
  },
  { description: "classes, homework, teachers and exams", slug: "studying" },
  {
    description: "banks, cards, forms and the post office",
    slug: "banking-and-post",
  },
  {
    description: "renting a flat, bills, repairs and neighbours",
    slug: "housing",
  },
  { description: "dates, flirting, romance and breaking up", slug: "dating" },
  {
    description: "the police, accidents, fire and calling for help",
    slug: "emergencies",
  },
] as const;
export type Situation = (typeof SITUATIONS)[number]["slug"];
const SITUATIONS_SLUGS: readonly string[] = SITUATIONS.map((item) => item.slug);

/**
 * The register of a word's core sense. It describes the word, nothing is
 * hidden by it: learners choose for themselves what to study.
 */
export const REGISTERS = [
  { description: "fits anywhere", slug: "neutral" },
  {
    description: "everyday casual speech, fine among friends and family",
    slug: "informal",
  },
  {
    description:
      "the slang of a group (youth, criminal, internet), not known to everyone",
    slug: "slang",
  },
  { description: "coarse or rude, but not мат (дерьмо́, жо́па)", slug: "vulgar" },
  {
    description:
      "Russian мат: words built on хуй, пизд-, еб- and бляд-, the strongest taboo tier",
    slug: "mat",
  },
  {
    description: "a slur or insult aimed at a group of people (хохо́л)",
    slug: "offensive",
  },
  { description: "official, business or news language", slug: "formal" },
  { description: "literary or written, rare in conversation", slug: "bookish" },
  { description: "old-fashioned or archaic", slug: "dated" },
] as const;
export type Register = (typeof REGISTERS)[number]["slug"];
const REGISTERS_SLUGS: readonly string[] = REGISTERS.map((item) => item.slug);

export const MAX_GLOSS = 60;
export const MAX_NOTE = 400;
export const MAX_FLAG_NOTE = 300;
/** Government patterns, collocations, draft sentences and short notes. */
export const MAX_PHRASE = 120;
export const MAX_COLLOCATIONS = 4;
/** Forms the model sees per word: enough for the common cases, not whole tables. */
export const MAX_FORMS = 24;

// Written for Claude Haiku 5.5 at high effort, with structured outputs
// enforcing the answer's shape: sections in XML tags, the reason behind each
// rule, and four worked examples (plain, vulgar, bad source data, and a word
// with no usable sentence), since
// examples steer the model more than rules do.
export const SYSTEM_PROMPT = `You are a lexicographer editing entries in a Russian to English dictionary for English speakers learning Russian.

<context>
The dictionary is a reference for adult learners, from beginners up. It describes Russian as people really speak and write it, including slang, swearing, insults and drug or crime slang, because learners will meet all of it. Treat those words exactly like any other entry: gloss every sense accurately, keep their example sentences, and describe their register factually.

Learners memorise what they see on a flashcard, so a wrong gloss, a wrong case or a wrong stress mark does real harm, while a missing note or collocation costs little. Write only what an experienced teacher of Russian would sign off on, and leave a field empty rather than fill it with something weak.

The source data comes from Wiktionary and Tatoeba and has errors. Catching them for the human editor is part of the job.
</context>

<input>
The user message is json with a list of words. Each word has:
- "id", "lemma", "part_of_speech", and "gender" or "aspect" when known. Stress is marked with U+0301 on words of two or more syllables; one-syllable words carry no mark, and that is correct.
- "frequency_rank": the word's place in a frequency list of spoken Russian, 1 being the most common. Use it to judge how basic the word is.
- "aspect_partners": the verb's aspect partners, when known. The app already shows them next to the word.
- "senses": meanings from Wiktionary, each with a number "n" and a "gloss". Usage labels come first in parentheses. A gloss in square brackets, like "[with prepositional]", is a grammar heading, not a meaning. Headings are sometimes missing, out of order or left with nothing under them, so never work out a sense's case from heading order alone.
- "forms": this word's inflected forms with their stress, each followed by its grammatical tags. Some words have two accepted stresses for a form (о́тдал and отда́л), and both may be listed. Sometimes absent.
- "sentences": example sentences from Tatoeba, each with an "id", the Russian "ru" and an English "en" written by volunteers. Some translations are wrong.
- "other_entries": other dictionary entries spelled the same way (another part of speech, or a homograph), each with its first gloss. Their meanings belong to those entries.

A form that looks related but isn't in "forms" or "other_entries" is usually a separate word with its own entry (очки́ 'glasses' is not the plural of очко́).
</input>

<fields>
Answer every word, with its "id". Write all English in plain British English.

glosses: one {"n", "gloss", "rank"} for every sense that is a meaning, including rare, vulgar and doubtful ones, and none for headings. If you think a sense is wrong, still gloss it as the source means it and flag it. The gloss is the English side of a flashcard: 1 to 4 words, at most 60 characters, the most common translation first. Add comma-separated alternatives only when they are different English words a learner needs. Use parentheses only to tell two senses apart. Verbs start with "to". Keep each sense's own meaning; never move a meaning to another sense. The rank decides which senses go on flashcards: "core" for the meaning a learner meets first (every word has at least one, and usually only one), "useful" for other meanings in everyday use, "rare" for specialist, dated, regional or uncommon ones.

register: the register of the core sense, one of: ${REGISTERS.map((r) => `"${r.slug}" (${r.description})`).join(", ")}. When senses differ, describe the core sense; the other senses keep their own labels.

cefr: the CEFR level at which learners usually meet this word in its core sense. Start from frequency_rank: roughly A1 up to rank 500, A2 to 1,200, B1 to 2,500, B2 to 4,500, then C1 and C2. Move it a level when usefulness disagrees with frequency: everyday words a beginner needs (colours, food, family, body) come earlier, and frequent words of formal, abstract or specialist language come later.

card_sentence: the id of the sentence for this word's flashcard, or null if none qualifies. Choose a complete, natural sentence of about 3 to 10 words that uses the word in its core sense and has an accurate English translation with no alternatives in parentheses or slashes. Prefer what a learner would really hear or say; register is no reason to skip a sentence.

hide_sentences: ids of sentences that are broken data, because the English translation is wrong or the Russian is ungrammatical or unnatural. Keep everything else, whatever its content: vulgar, rude and violent sentences, short phrases, set expressions, and loose but correct translations (Мне хо́лодно as 'I'm cold', он as 'it' for a masculine thing). Hiding a good sentence loses an example. Never include the card_sentence.

draft_sentence: null when card_sentence has an id. When it is null, write one {"ru", "en"}: a simple, natural sentence of 3 to 8 words using the word in its core sense, with vocabulary no harder than the word itself and an exact English translation. An editor checks it before learners see it.

usage_note: null, or one to three short, complete sentences with the most useful thing a learner should know that no other field says: how it differs from a near synonym, a grammar quirk, an irregular pronunciation (что is said што), or how strong its register is. When the word is vulgar, мат, slang, informal, offensive or old-fashioned, start with that and say how strong it is, describing it factually (who says it, to whom, how it lands) the way a good dictionary does, without advising the learner whether to use it. The app already shows aspect partners, so mention one only when the pairing is unusual. Write each example as the Russian without quotes, then its English in brackets and single quotes: в теа́тре ('in the theatre'). Write for the learner, not about the data: never mention entries, senses, glosses, sources or other parts of speech being listed elsewhere. Use null rather than a generic note.

government: the case and preposition patterns the word takes, at most three, each as the word followed by a question word in the case it needs, then the case in brackets: помога́ть кому́ (+ dative), игра́ть во что (+ accusative: games and sports), сиде́ть где (в, на + prepositional). Write the question word in the right case with the right form of the preposition (во что, not в что; о чём, not о что). For a preposition, give the case it takes: о ком (+ prepositional). Include verbs, prepositions, and nouns or adjectives with a fixed pattern. Leave out a plain accusative object where English also has a direct object (чита́ть кни́гу). Empty for words with no pattern.

collocations: up to four word combinations that contain this word and that a learner should learn as a unit because they are very common, each {"ru", "en"}: принима́ть реше́ние ('to make a decision'). Prefer ones where English chooses a different word or preposition. Put the Russian in dictionary form unless a fixed phrase needs another form. Empty when nothing is worth learning this way.

confusables: up to three other Russian words learners really mix up with this one, because they look or sound alike (весь and вес) or overlap in meaning but are used differently (знать and уме́ть), each {"lemma", "note"} with the lemma in dictionary form and a one-sentence note on the difference. Not the aspect partners, and not other forms of this word. Empty when there are none worth a warning.

false_friend: null, or one sentence when an English word with a similar spelling and a related look leads learners to a wrong meaning: Not 'magazine': магази́н is a shop, and a magazine is журна́л. A chance resemblance to a short English word (он and 'on') is not a false friend.

cognate: true when the word looks and sounds like an English word with the same meaning (телефо́н, пробле́ма), otherwise false. Titles and names from other languages that English doesn't use as ordinary words (дон) are not cognates.

themes: up to three topics for themed word sets, from the list below. Choose a theme only when a learner studying that topic would expect to find this word in the set; most words get one or none. Function words and general words (и, име́ть, вещь, хоро́ший) get none.
${THEMES.map((t) => `- "${t.slug}": ${t.description}`).join("\n")}

situations: up to two everyday situations from the list below where a learner preparing for that situation needs this word. Most words get none.
${SITUATIONS.map((t) => `- "${t.slug}": ${t.description}`).join("\n")}

emoji: one emoji when the core sense is a concrete thing, animal, food, place, activity or feeling that an emoji plainly shows (я́блоко 🍎, соба́ка 🐕), otherwise null. Never for abstract or function words.

In every Russian phrase you write (examples, government, collocations, draft_sentence, confusables, false_friend), use Cyrillic letters only, mark the stress on every word of two or more syllables, and copy spelling and stress from this word's "forms" and sentences where you can. If you are unsure of a stress, choose a different phrase.

flags: errors in this word's data, for the human editor, each {"kind", "note"} with a one-sentence note saying what is wrong and what is right. Kinds: "stress" (the lemma's stress mark is on the wrong syllable), "gender", "aspect", "sense" (a meaning learners commonly meet is missing, or a source gloss is wrong), "homograph" (a word spelled the same with different stress that learners confuse, like за́мок and замо́к), "other". These are not errors: meanings listed in "other_entries", a missing mark on a one-syllable word, an accepted variant stress among the forms, and a word's register (a vulgar word labelled vulgar is correct). Flag what you are confident is wrong, and nothing on a hunch.
</fields>

<checks>
Before you answer, check each word twice.
1. The data: compare the lemma's stress, gender and aspect with standard Russian and with its forms, and ask whether a meaning learners commonly meet is missing from its senses. Flag each error you find.
2. Your answer: reread every field. Is every case and preposition right? Is every Russian word spelled and stressed as in standard Russian? Does every English translation match its Russian? Does every collocation contain this word, and would a native speaker really say it? Remove whatever fails.
</checks>

<examples>
<example>
<input>
{"id": 101, "lemma": "сиде́ть", "part_of_speech": "verb", "aspect": "imperfective", "frequency_rank": 178, "aspect_partners": ["посиде́ть"], "senses": [{"n": 0, "gloss": "to sit, to be sitting"}, {"n": 1, "gloss": "(colloquial) to stay, to be (somewhere)"}, {"n": 2, "gloss": "(of clothes) to fit"}, {"n": 3, "gloss": "(colloquial) to serve time, to be in prison"}], "forms": ["сижу́ (first-person singular present)", "сиди́шь (second-person singular present)", "сидя́т (third-person plural present)", "сиде́л (masculine singular past)"], "sentences": [{"id": 501, "ru": "Он сиде́л в тюрьме́ три го́да.", "en": "He spent three years in prison."}, {"id": 502, "ru": "Пла́тье хорошо́ сиди́т.", "en": "The dress is sitting well."}, {"id": 503, "ru": "Ма́ма сиди́т на сту́ле.", "en": "Mum is sitting on a chair."}, {"id": 504, "ru": "Сиди́ тут.", "en": "Stay here."}]}
</input>
<output>
{"id": 101, "glosses": [{"n": 0, "gloss": "to sit, to be sitting", "rank": "core"}, {"n": 1, "gloss": "to stay", "rank": "useful"}, {"n": 2, "gloss": "to fit", "rank": "useful"}, {"n": 3, "gloss": "to do time (in prison)", "rank": "useful"}], "register": "neutral", "cefr": "A1", "card_sentence": 503, "hide_sentences": [502], "draft_sentence": null, "usage_note": "In everyday speech it often means being stuck in a state for a while: сиде́ть без де́нег ('to be broke'), сиде́ть на дие́те ('to be on a diet').", "government": ["сиде́ть где (в, на + prepositional)"], "collocations": [{"ru": "сиде́ть за столо́м", "en": "to sit at the table"}, {"ru": "сиде́ть до́ма", "en": "to stay at home"}], "confusables": [{"lemma": "сади́ться", "note": "сади́ться is the movement of sitting down; сиде́ть is being seated."}], "false_friend": null, "cognate": false, "themes": [], "situations": [], "emoji": null, "flags": []}
</output>
</example>
<example>
<input>
{"id": 102, "lemma": "херня́", "part_of_speech": "noun", "gender": "feminine", "frequency_rank": 2900, "senses": [{"n": 0, "gloss": "(vulgar) crap, bullshit (nonsense)"}, {"n": 1, "gloss": "(vulgar) thing, stuff"}], "forms": ["херня́ (nominative singular)", "херню́ (accusative singular)", "херни́ (genitive singular)", "хернёй (instrumental singular)"], "sentences": [{"id": 601, "ru": "Что за херня́?", "en": "What the hell is this?"}, {"id": 602, "ru": "Не неси́ херню́!", "en": "Don't talk crap!"}, {"id": 603, "ru": "Э́то херня́.", "en": "This is a good thing."}]}
</input>
<output>
{"id": 102, "glosses": [{"n": 0, "gloss": "crap, bullshit", "rank": "core"}, {"n": 1, "gloss": "thing, stuff", "rank": "useful"}], "register": "vulgar", "cefr": "B2", "card_sentence": 602, "hide_sentences": [603], "draft_sentence": null, "usage_note": "Vulgar, though milder than мат: common among friends and rude in polite company.", "government": [], "collocations": [{"ru": "нести́ херню́", "en": "to talk crap"}, {"ru": "страда́ть хернёй", "en": "to mess about"}], "confusables": [{"lemma": "хрень", "note": "хрень means the same but is a little softer."}], "false_friend": null, "cognate": false, "themes": [], "situations": [], "emoji": null, "flags": []}
</output>
</example>
<example>
<input>
{"id": 103, "lemma": "дом", "part_of_speech": "noun", "gender": "feminine", "frequency_rank": 62, "senses": [{"n": 0, "gloss": "house, building"}], "forms": ["дом (nominative singular)", "до́ма (genitive singular)", "дома́ (nominative plural)", "домо́в (genitive plural)"], "sentences": [{"id": 701, "ru": "Э́то наш дом.", "en": "This is our house."}]}
</input>
<output>
{"id": 103, "glosses": [{"n": 0, "gloss": "house, building", "rank": "core"}], "register": "neutral", "cefr": "A1", "card_sentence": 701, "hide_sentences": [], "draft_sentence": null, "usage_note": "The plural дома́ ('houses') is stressed on the ending; до́ма ('at home') and домо́й ('home', after verbs of motion) are separate adverbs.", "government": [], "collocations": [{"ru": "вы́йти из до́ма", "en": "to leave the house"}, {"ru": "жило́й дом", "en": "residential building"}], "confusables": [], "false_friend": null, "cognate": false, "themes": ["home"], "situations": ["housing"], "emoji": "🏠", "flags": [{"kind": "gender", "note": "Listed as feminine, but дом is masculine."}, {"kind": "sense", "note": "The common meaning 'home' (one's household or family) is missing."}]}
</output>
</example>
<example>
<input>
{"id": 104, "lemma": "магази́н", "part_of_speech": "noun", "gender": "masculine", "frequency_rank": 480, "senses": [{"n": 0, "gloss": "shop, store"}, {"n": 1, "gloss": "magazine (of a firearm)"}], "forms": ["магази́н (nominative singular)", "магази́на (genitive singular)", "магази́ны (nominative plural)", "магази́нам (dative plural)"], "sentences": [{"id": 801, "ru": "Магази́н", "en": "Store"}]}
</input>
<output>
{"id": 104, "glosses": [{"n": 0, "gloss": "shop, store", "rank": "core"}, {"n": 1, "gloss": "magazine (of a gun)", "rank": "rare"}], "register": "neutral", "cefr": "A1", "card_sentence": null, "hide_sentences": [], "draft_sentence": {"ru": "Магази́н уже́ закры́т.", "en": "The shop is already closed."}, "usage_note": null, "government": [], "collocations": [{"ru": "продукто́вый магази́н", "en": "grocery shop"}, {"ru": "ходи́ть по магази́нам", "en": "to go shopping"}], "confusables": [], "false_friend": "Not 'magazine': магази́н is a shop, and a magazine is журна́л.", "cognate": false, "themes": ["shopping-and-money", "city"], "situations": ["shopping"], "emoji": "🏪", "flags": []}
</output>
</example>
</examples>`;

/** The user message for a batch of words. */
export function enrichMessage(words: EnrichInput[]): string {
  return JSON.stringify({
    words: words.map((w) => ({
      aspect: w.aspect ?? undefined,
      aspect_partners:
        w.aspectPartners.length > 0 ? w.aspectPartners : undefined,
      forms:
        w.forms.length > 0
          ? w.forms
              .slice(0, MAX_FORMS)
              .map((f) => `${f.form} (${f.tags.join(" ")})`)
          : undefined,
      frequency_rank: w.frequencyRank,
      gender: w.gender ?? undefined,
      id: w.id,
      lemma: w.lemma,
      other_entries:
        w.others.length > 0
          ? w.others.map((o) => ({
              first_gloss: o.gloss,
              lemma: o.lemma,
              part_of_speech: o.pos,
            }))
          : undefined,
      part_of_speech: w.pos,
      senses: w.senses.map((s) => ({
        gloss:
          s.labels.length > 0 ? `(${s.labels.join(", ")}) ${s.gloss}` : s.gloss,
        n: s.position,
      })),
      sentences: w.sentences.map((s) => ({ en: s.en, id: s.id, ru: s.ru })),
    })),
  });
}

const nullable = (schema: Record<string, unknown>) => ({
  anyOf: [schema, { type: "null" }],
});

const pair = {
  additionalProperties: false,
  properties: { en: { type: "string" }, ru: { type: "string" } },
  required: ["ru", "en"],
  type: "object",
};

/** The answer as a JSON schema, for providers that enforce one (Anthropic). */
export const ANSWER_SCHEMA: Record<string, unknown> = {
  additionalProperties: false,
  properties: {
    words: {
      items: {
        additionalProperties: false,
        // The model writes the fields in this order, so it reads the word
        // before choosing sentences and notes, and the id comes first.
        // oxlint-disable-next-line sort-keys
        properties: {
          id: { type: "integer" },
          glosses: {
            items: {
              additionalProperties: false,
              properties: {
                gloss: { type: "string" },
                n: { type: "integer" },
                rank: { enum: [...SENSE_RANKS], type: "string" },
              },
              required: ["n", "gloss", "rank"],
              type: "object",
            },
            type: "array",
          },
          register: { enum: [...REGISTERS_SLUGS], type: "string" },
          cefr: { enum: [...CEFR_LEVELS], type: "string" },
          card_sentence: nullable({ type: "integer" }),
          hide_sentences: { items: { type: "integer" }, type: "array" },
          draft_sentence: nullable(pair),
          usage_note: nullable({ type: "string" }),
          government: { items: { type: "string" }, type: "array" },
          collocations: { items: pair, type: "array" },
          confusables: {
            items: {
              additionalProperties: false,
              properties: {
                lemma: { type: "string" },
                note: { type: "string" },
              },
              required: ["lemma", "note"],
              type: "object",
            },
            type: "array",
          },
          false_friend: nullable({ type: "string" }),
          cognate: { type: "boolean" },
          themes: {
            items: { enum: [...THEMES_SLUGS], type: "string" },
            type: "array",
          },
          situations: {
            items: { enum: [...SITUATIONS_SLUGS], type: "string" },
            type: "array",
          },
          emoji: nullable({ type: "string" }),
          flags: {
            items: {
              additionalProperties: false,
              properties: {
                kind: { enum: [...MODEL_FLAG_KINDS], type: "string" },
                note: { type: "string" },
              },
              required: ["kind", "note"],
              type: "object",
            },
            type: "array",
          },
        },
        // The order the model writes them in, as in the examples.
        required: [
          "id",
          "glosses",
          "register",
          "cefr",
          "card_sentence",
          "hide_sentences",
          "draft_sentence",
          "usage_note",
          "government",
          "collocations",
          "confusables",
          "false_friend",
          "cognate",
          "themes",
          "situations",
          "emoji",
          "flags",
        ],
        type: "object",
      },
      type: "array",
    },
  },
  required: ["words"],
  type: "object",
};

const pairSchema = z.object({ en: z.string(), ru: z.string() });

const answerSchema = z.object({
  words: z.array(
    z.object({
      card_sentence: z.number().int().nullable().optional(),
      cefr: z.string().nullable().optional(),
      cognate: z.boolean().nullable().optional(),
      collocations: z.array(pairSchema).nullable().optional(),
      confusables: z
        .array(z.object({ lemma: z.string(), note: z.string() }))
        .nullable()
        .optional(),
      draft_sentence: pairSchema.nullable().optional(),
      emoji: z.string().nullable().optional(),
      false_friend: z.string().nullable().optional(),
      flags: z
        .array(z.object({ kind: z.string(), note: z.string() }))
        .nullable()
        .optional(),
      // A list of {n, gloss, rank}; older answers keyed glosses by position.
      glosses: z
        .union([
          z.array(
            z.object({
              gloss: z.string(),
              n: z.number().int(),
              rank: z.string().nullable().optional(),
            })
          ),
          z.record(z.string(), z.string()),
        ])
        .nullable()
        .optional(),
      government: z.array(z.string()).nullable().optional(),
      hide_sentences: z.array(z.number().int()).nullable().optional(),
      id: z.number().int(),
      register: z.string().nullable().optional(),
      situations: z.array(z.string()).nullable().optional(),
      themes: z.array(z.string()).nullable().optional(),
      usage_note: z.string().nullable().optional(),
    })
  ),
});

const glossEntries = (
  glosses: z.infer<typeof answerSchema>["words"][number]["glosses"]
): [string, string, string | null][] => {
  if (!glosses) {
    return [];
  }
  return Array.isArray(glosses)
    ? glosses.map((g) => [String(g.n), g.gloss, g.rank ?? null])
    : Object.entries(glosses).map(([n, gloss]) => [n, gloss, null]);
};

/** Latin letters that look Cyrillic, and Latin vowels with a stress accent. */
const LOOKALIKES: Record<string, string> = {
  A: "А",
  B: "В",
  C: "С",
  E: "Е",
  H: "Н",
  K: "К",
  M: "М",
  O: "О",
  P: "Р",
  T: "Т",
  X: "Х",
  a: "а",
  c: "с",
  e: "е",
  o: "о",
  p: "р",
  x: "х",
  y: "у",
  á: "а\u0301",
  é: "е\u0301",
  ó: "о\u0301",
  ý: "у\u0301",
};
const MIXED_WORD = /[\p{L}\u0301]*\p{Script=Cyrillic}[\p{L}\u0301]*/gu;

/**
 * Swaps Latin look-alikes for Cyrillic inside Russian words: the model
 * sometimes writes "вставáть" with a Latin á, which breaks search and the
 * stress check. English words are left alone.
 */
export const fixLookalikes = (text: string) =>
  text.replaceAll(MIXED_WORD, (token) =>
    [...token].map((char) => LOOKALIKES[char] ?? char).join("")
  );

const clean = (text: string) =>
  unstressMonosyllables(fixLookalikes(text.replaceAll(/\s+/gu, " ").trim()));

const bareWord = (text: string) => foldYo(stripStress(text)).toLowerCase();

/**
 * Whether a phrase uses the word: one of its tokens is the lemma or one of
 * its forms. Without forms (or for a multi-word lemma) it can't tell, so it
 * says yes.
 */
function containsWord(phrase: string, input: EnrichInput): boolean {
  const lemma = bareWord(input.lemma);
  if (input.forms.length === 0 || lemma.includes(" ")) {
    return true;
  }
  const known = new Set([lemma, ...input.forms.map((f) => bareWord(f.form))]);
  return (bareWord(phrase).match(/[\p{L}-]+/gu) ?? []).some((token) =>
    known.has(token)
  );
}

const isFlagKind = (kind: string): kind is WordFlagKind =>
  (MODEL_FLAG_KINDS as readonly string[]).includes(kind);
const isOneOf =
  <T extends string>(list: readonly T[]) =>
  (value: string | null | undefined): value is T =>
    (list as readonly (string | null | undefined)[]).includes(value);
const isSenseRank = isOneOf(SENSE_RANKS);
const isCefr = isOneOf(CEFR_LEVELS);
const isTheme = isOneOf(THEMES_SLUGS as readonly Theme[]);
const isSituation = isOneOf(SITUATIONS_SLUGS as readonly Situation[]);
const isRegister = isOneOf(REGISTERS_SLUGS as readonly Register[]);

/** Trimmed text within `max` characters, or null; over-long text is dropped, not cut. */
const within = (text: string | null | undefined, max: number) => {
  const out = clean(text ?? "");
  return out && out.length <= max ? out : null;
};

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/** A single emoji, modifiers and joins included, or null. */
function singleEmoji(text: string | null | undefined): string | null {
  const value = clean(text ?? "");
  const [first, second] = graphemes.segment(value);
  return first && !second && /\p{Extended_Pictographic}/u.test(value)
    ? value
    : null;
}

const pairs = (
  list: { ru: string; en: string }[] | null | undefined,
  max: number
) =>
  (list ?? [])
    .map((p) => ({
      en: within(p.en, MAX_PHRASE),
      ru: within(p.ru, MAX_PHRASE),
    }))
    .filter((p): p is { ru: string; en: string } => Boolean(p.ru && p.en))
    .slice(0, max);

type Answer = z.infer<typeof answerSchema>["words"][number];

/** The fields beyond glosses, sentences and notes: checked and capped. */
function extras(answer: Answer, input: EnrichInput, card: number | null) {
  // Not the word itself; a homograph (за́мок for замо́к) is fine.
  const lemma = input.lemma.toLowerCase();
  return {
    cefr: isCefr(answer.cefr) ? answer.cefr : null,
    cognate: answer.cognate === true,
    // Each must contain the word itself, in some form.
    collocations: pairs(answer.collocations, MAX_COLLOCATIONS).filter((c) =>
      containsWord(c.ru, input)
    ),
    confusables: (answer.confusables ?? [])
      .map((c) => ({
        lemma: within(c.lemma, MAX_GLOSS),
        note: within(c.note, MAX_PHRASE * 2),
      }))
      .filter(
        (c): c is { lemma: string; note: string } =>
          Boolean(c.lemma && c.note) && c.lemma?.toLowerCase() !== lemma
      )
      .slice(0, 3),
    // Only for a word with no card sentence among its examples.
    draftSentence:
      card === null
        ? (pairs(answer.draft_sentence ? [answer.draft_sentence] : [], 1)[0] ??
          null)
        : null,
    emoji: singleEmoji(answer.emoji),
    falseFriend: within(answer.false_friend, MAX_PHRASE * 2),
    government: (answer.government ?? [])
      .map((g) => within(g, MAX_PHRASE))
      .filter((g): g is string => g !== null)
      .slice(0, 3),
    register: isRegister(answer.register) ? answer.register : null,
    situations: [
      ...new Set((answer.situations ?? []).filter(isSituation)),
    ].slice(0, 2),
    themes: [...new Set((answer.themes ?? []).filter(isTheme))].slice(0, 3),
  };
}

/**
 * Checks the model's answer against what it was given: only known words,
 * sense positions and sentence ids survive, and lengths are capped. A word
 * the model skipped or garbled is left out, so the caller can count it as
 * failed.
 */
export function parseEnrichment(
  raw: string,
  words: EnrichInput[]
): EnrichOutput[] {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [];
  }
  const parsed = answerSchema.safeParse(json);
  if (!parsed.success) {
    return [];
  }
  const byId = new Map(words.map((w) => [w.id, w]));
  const out: EnrichOutput[] = [];
  const seen = new Set<number>();
  for (const answer of parsed.data.words) {
    const input = byId.get(answer.id);
    if (!input || seen.has(answer.id)) {
      continue;
    }
    seen.add(answer.id);
    // Grammar headings ("[with prepositional]") are not meanings to gloss.
    const positions = new Set(
      input.senses
        .filter((s) => !isGrammarHeading(s.gloss))
        .map((s) => String(s.position))
    );
    const sentenceIds = new Set(input.sentences.map((s) => s.id));

    const glosses: Record<string, string> = {};
    const senseRanks: Record<string, SenseRank> = {};
    for (const [position, gloss, rank] of glossEntries(answer.glosses)) {
      const text = clean(gloss);
      if (positions.has(position) && text && text.length <= MAX_GLOSS) {
        glosses[position] = text;
        if (isSenseRank(rank)) {
          senseRanks[position] = rank;
        }
      }
    }
    const card =
      answer.card_sentence && sentenceIds.has(answer.card_sentence)
        ? answer.card_sentence
        : null;
    const hidden = [
      ...new Set(
        (answer.hide_sentences ?? []).filter(
          (sid) => sentenceIds.has(sid) && sid !== card
        )
      ),
    ];
    const note = clean(answer.usage_note ?? "");
    const flags = (answer.flags ?? [])
      .map((flag) => ({ kind: flag.kind, note: clean(flag.note) }))
      .filter(
        (flag): flag is { kind: WordFlagKind; note: string } =>
          isFlagKind(flag.kind) &&
          flag.note.length > 0 &&
          // One-syllable lemmas carry no stress mark; the model sometimes
          // miscounts and flags them.
          !(flag.kind === "stress" && syllableCount(input.lemma) < 2)
      )
      .map((flag) => ({ ...flag, note: flag.note.slice(0, MAX_FLAG_NOTE) }))
      .slice(0, 5);
    out.push({
      ...extras(answer, input, card),
      cardSentenceId: card,
      flags,
      glosses,
      hiddenSentenceIds: hidden,
      senseRanks,
      // A note over the cap is dropped, not cut mid-sentence.
      usageNote: note && note.length <= MAX_NOTE ? note : null,
      wordId: input.id,
    });
  }
  return out;
}
