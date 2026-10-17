# Practice modes

Status: planned 2026-10-17. Every mode below ships behind one registry so Vadim can play them all and prune the ones that don't earn their place.

## Principles

- **Practice never schedules.** Results go to `practice_log` only; the scheduler never reads it (product spec §7.10). No schema change: `practice_log.mode` is text.
- **Premium.** Every mode uses `entitledProcedure`, like Match today. Free learners get the paywall, not an error.
- **Studied words only.** Each question is built around a word the learner has studied (any stage but New). Learning and Growing words come first, then Solid and Rooted. Other dictionary words only appear as wrong options.
- **No guessing.** A question is built only when its answer is unambiguous. When the data is unclear (a pattern we can't parse, two options with the same spelling, a missing form), the generator skips that word. It doesn't guess.
- **Approved content only.** Words, forms, sentences and enrichment pass the same `approved` filters the word page uses. The current enrichment row only.
- **One registry.** A mode is one registry entry, one generator and a question kind the UI already knows. Pruning a mode means deleting its entry and generator.

## Shape

### Server (`packages/api/src/practice/`)

| File | Job |
|---|---|
| `modes.ts` | The registry: id, title, one-line description, question kind, round size, minimum material. |
| `pool.ts` | Loads the learner's studied words grouped by stage, once per round. |
| `forms.ts` | Finds a word's form inside a Russian phrase, reads its grammatical tags, and fetches the same form of other words. Shared by Case, Phrase and Confusables. |
| `stress.ts` | Splits a stressed word into vowels and returns the stressed positions. |
| `<mode>.ts` | One generator per mode: pure functions over loaded rows plus `random`, unit tested without a database. |

Procedures in `routers/practice.ts`:

- `practice.modes`: for the hub, each mode with `available` (enough material for a round) and the learner's last score.
- `practice.round({ mode })`: one round of questions. It replaces `practice.match`; web and native ship together, and no store build exists yet.
- `practice.log({ mode, results })`: unchanged, with the mode enum now coming from the registry.

### Question kinds

```ts
type Question =
  | { kind: "choice"; wordId; prompt: Prompt; options: string[]; answer: number; explain?: string }
  | { kind: "stress"; wordId; text: string; vowels: number[]; answers: number[]; gloss: string }
  | { kind: "match"; pairs: { wordId; left: string; right: string }[] };

// A prompt is a Russian line with a gap, an English line and an optional hint.
type Prompt = { ru: string; gap?: [start, end]; en?: string; hint?: string };
```

### Client (`packages/client/src/practice/`)

- `quiz.ts`: a pure reducer for `choice` and `stress` rounds (pick, reveal, next, finish, results), unit tested.
- `match.ts`: kept, with multi-board rounds.
- `use-practice-round.ts`: one hook for every mode. It deals the round, handles loading, empty, locked and error states, logs the finished round (retried once, never blocking) and sends `practice_round_finished` with the mode. It replaces the plumbing in `use-match-round.ts`.

### UI (web and native)

- **Hub** at `/practice`: one row per mode with its title, a line on what it trains, and a disabled state with the reason ("Study a few more nouns first"). Today's practice button opens the hub. Desktop shows a two-column grid of modes.
- **Mode screen** at `/practice/$mode`: one shell (close, progress, the question, the answer feedback with its note, Continue). The finish screen has the score, a recap of missed words linked to their word pages, then Play again and Other modes.
- Question views: `ChoiceQuestion` (reuses `ChoiceList`), `StressQuestion` (tap a vowel) and `MatchBoard`.
- **Keyboard on web:** 1–4 pick an option, Enter continues. Match uses 1–5 for words and A–E for meanings.
- **Flag this question:** a small link in the feedback that opens the existing word report, so bad AI data surfaces in the admin flags queue.

## Modes

Rounds are 10 questions unless noted. Coverage counts are from dev (5,000 words).

### 1. Match, refactored and improved

What exists: 5 word ↔ meaning pairs, one board, timer. Changes:

- Moves onto the shared hook, shell and finish screen. The old `MatchGame` component and `use-match-round.ts` go.
- **Three boards a round** (15 words), so a round is long enough to be worth opening. The timer runs across the round.
- **Missed words first:** words the learner lapsed on recently (Words to watch) lead the deal, then Learning and Growing words.
- **Finish recap:** the words that took a wrong pair, with their meanings and links.
- **Keyboard play on web** (see above), and a calmer wrong-pair shake that doesn't move the layout.

### 2. Tap the stress

- **Shows:** a studied word or one of its forms without the stress mark (`руку`, gloss "hand, accusative"). Tap the stressed vowel; the answer then shows in the stress colour.
- **Data:** `word_form.stressed` and the stressed lemma. Every word has it.
- **Rules:**
  - Mix lemmas and forms, preferring forms whose stress differs from the lemma (рука́ → ру́ку).
  - Skip single-vowel words and words with ё, where the stress is given.
  - Forms with two marked stresses accept either.

### 3. Case trainer

- **Shows:** `помога́ть ___` with "help (someone)". The options are one studied noun in up to four cases (бра́ту / бра́та / бра́том / бра́те). After answering: "помогать takes the dative".
- **Data:** `word_enrichment.government` (1,688 words) for the pattern and its case, plus `word_form` tags for the options. `word.animate` picks a person noun for кто-patterns (кому, кем) and a thing for что-patterns.
- **Rules:**
  - Parse the pattern into lead words and a case. Patterns that don't parse are skipped.
  - When a word has several patterns with different cases, it's used only if each pattern carries a meaning note (на: "onto" accusative, "on, at" prepositional). The note is then shown as the hint.
  - Options with the same spelling (genitive and accusative of animate nouns) are merged, and the merged option counts as right when either case is right.

### 4. Phrase builder

- **Shows:** `приня́ть ___` with "make a decision". Pick реше́ние from three other studied nouns in the same form.
- **Data:** `word_enrichment.collocations` (3,707 words), with `forms.ts` to find the headword inside the phrase.
- **Rules:**
  - The gap is the studied headword, in the form the phrase uses. Wrong options are studied words of the same part of speech, in the same grammatical form.
  - Skip a phrase when the headword can't be found in it, or when fewer than three wrong options have that form.

### 5. Easily confused

- **Shows:** a real example sentence with the studied word blanked and its English translation, plus two options: the word and the one it's confused with (в / на, знать / уметь, есть / быть). After answering, the AI note explains the difference.
- **Data:** `word_enrichment.confusables` (3,351 words, already resolved to dictionary entries), example sentences linked through `sentence_word`, and `forms.ts` for the matching form of the other word.
- **Rules:**
  - Only the sentence's own word counts as right.
  - Skip a sentence when the other word has no form with the same tags.
  - Prefer short sentences (under 12 words).

### 6. Aspect partners

- **Shows:** an imperfective verb (`де́лать`, "do"). Pick its perfective partner from four (сде́лать, and three wrong options sharing a prefix or the same first letters).
- **Data:** `word_relation` of kind `aspect_partner` (1,226 pairs) and `word.aspect`.
- **Rules:**
  - The direction alternates (perfective → imperfective too).
  - Wrong options are verbs of the target aspect. A pair with more than one partner accepts any of them.
- **Not planned:** choosing the aspect for a gap in a sentence. Both aspects are often grammatical, so the answer would be ambiguous.

### 7. Root families (Match boards)

- **Shows:** a Match board of up to five words that share a root with a studied word (ход: вы́ход, вход, перехо́д, ходи́ть, уходи́ть) and their meanings, with the root shown above the board.
- **Data:** `word_root` and `root` (4,609 links), approved links only, as on the word page.
- **Rules:**
  - Roots with at least four approved family members with distinct meanings. Three boards a round.
  - Teaches how a family branches. It's the most *Rooted* mode.

### 8. Gender sort

- **Shows:** a noun (`ко́мната`); pick он / она́ / оно́. After answering, the ending rule shows when there is one ("-а: usually feminine"). Exceptions get "an exception, like па́па".
- **Data:** `word.gender` for nouns. Skip "common" gender and pluralia tantum.
- **Rules:** 15 quick questions; prefers exceptions (-ь nouns, masculine -а) once the learner has studied any.

## Delivery

One branch, `practice-modes`, stacked on `desktop-polish` (#83), so the practice screens use the new wide shell. One PR, in this order of commits:

1. Framework:
   - registry, pool, `practice.modes` and `practice.round`
   - quiz reducer and the shared hook
   - the hub and mode shell on web and native
   - Match moved onto it, with its improvements
2. Tap the stress and Gender sort (no cloze needed).
3. `forms.ts`, then Case trainer, Phrase builder and Easily confused.
4. Aspect partners and Root families.
5. QA:
   - `tour.mjs` plays one round of each mode on web
   - an `adb.sh` pass on native
   - contact sheets reviewed at desk and phone sizes

Tests:

- Each generator has unit tests: its rules, its skips, no ambiguous options, deterministic with a seeded `random`.
- `apps/server/test/practice.test.ts` covers `practice.modes` and one `practice.round` per mode against the real migrations, plus the paywall for a free learner.

No schema, env or infra change. Dev deploy only. Prod waits for Vadim's review.

## Pruning

After Vadim has played them, a mode goes by deleting its registry entry and generator, plus its question view if no other mode uses it. `practice_round_finished` carries the mode, so usage per mode shows in PostHog once prod has learners.
