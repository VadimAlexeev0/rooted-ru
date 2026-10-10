# Seed data sources (M1a)

Drafted 10 Oct 2026. Status: **recommendation, waiting on Vadim's decisions** (§5). Nothing here is final until he picks.

Nothing comes from the old app's data. Upstream sources the old app happened to use (OpenRussian) are judged on their merits like everything else.

I'm not a lawyer. Licence notes below are what each source states publicly; anything we ship should get a quick legal read before launch.

## 1. What the seed needs

From the plan (§4 Word detail, Search, Study):

- A **frequency rank** per lemma, to order new words and estimate level.
- **Lemmas with stress**, part of speech, gender, animacy.
- **All inflected forms with stress** (declension, conjugation, short forms, comparatives).
- **Aspect pairs** and related words.
- **English meanings**, split into senses.
- **Example sentences with English translations.**
- Audio is out of scope here: it comes from the M9 pipeline (TTS into R2).

## 2. Candidates

### Frequency

| Source | What it is | Licence | Commercial | Verdict |
|---|---|---|---|---|
| [wordfreq](https://github.com/rspeer/wordfreq) `ru` large list | Word-form frequencies blended from Wikipedia, OpenSubtitles 2018, news, Google Books, Twitter. Frozen at ~2021 (project sunset), which is fine for core vocabulary. On GitHub, so it can be pinned to a commit. | Data CC BY-SA 4.0, code Apache 2.0 | Yes, with attribution + share-alike | **Recommended** |
| [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) `ru` 2018 | Word-form counts from OpenSubtitles 2018 only. Good spoken-register signal. | CC BY-SA 4.0 | Yes | Optional cross-check for spoken words |
| Leipzig Corpora Collection (Russian news/web/wiki) | Corpora with word lists and sentences. | Downloads stated as CC BY | Yes | Fallback; site blocks automated fetching, so harder to script |
| OpenRussian's own rank | Rank field in the OpenRussian dump. Provenance of the rank isn't documented. | CC BY-SA (version not stated) | Yes | Not as a primary rank |
| Lyashevskaya & Sharoff 2009 / Sharoff Routledge frequency dictionary / Russian National Corpus lists | The best lemma-level lists academically. | No open licence (book copyright, RNC terms) | **No** | Avoid |

All the usable lists count **word forms**, not lemmas. We get a lemma rank by lemmatising each form with pymorphy3 (MIT) and its OpenCorpora dictionary, then summing. That runs only at seed-build time.

### Dictionary: lemmas, stress, forms, aspect, meanings

| Source | What it is | Licence | Commercial | Verdict |
|---|---|---|---|---|
| **English Wiktionary**, extracted with [wiktextract](https://github.com/tatuylonen/wiktextract) (JSON published at [kaikki.org](https://kaikki.org/dictionary/Russian/)) | Checked on книга and читать: stressed headword, full stressed declension and conjugation tables, English glosses per sense, aspect partners (читать → прочитать, почитать), usage examples with translations, IPA, Commons audio links. ~430k Russian word forms. Edited continuously. | Text CC BY-SA 4.0 (older revisions also CC BY-SA 3.0 / GFDL); wiktextract MIT | Yes, with attribution + share-alike | **Recommended** as the dictionary core |
| [OpenRussian](https://en.openrussian.org/dictionary-data) | Words, translations, declensions/conjugations, sentences; nightly dumps viewed and exported through TogetherDB. Itself built from Wiktionary (forms), Tatoeba (sentences), Dicipedia (translations) and Starling (forms). | "CC BY-SA" (no version given). Its audio is explicitly **not** open. | Yes for text, no for audio | Cross-check only (see §3) |
| OpenCorpora dictionary | ~400k lemmas with every form and full grammatical tags, but **no stress** and no translations. | CC BY-SA 3.0 | Yes | Use inside pymorphy3 for lemmatising and for tagging/validating forms, not as display data |
| Zaliznyak grammatical dictionary, ABBYY / Multitran glosses | High quality. | Proprietary | No | Avoid |

### Example sentences

| Source | What it is | Licence | Commercial | Verdict |
|---|---|---|---|---|
| [Tatoeba](https://tatoeba.org/en/downloads) ru–en pairs | Hundreds of thousands of Russian sentences, many linked to English translations. Quality is uneven and there's no stress marking. | CC BY 2.0 FR (a subset CC0). Audio is per-contributor and unusable when no licence is set. | Yes, attribution only (no share-alike) | **Recommended** as a candidate pool, filtered and approved by an editor |
| Wiktionary usage examples | Short phrases per sense, already translated and stressed. | Same as Wiktionary | Yes | **Recommended** (comes free with the dictionary core) |
| Sentences written in our M9 pipeline | Model-drafted, editor-approved, written for our level and sense. | Ours | Yes | **Recommended** for curated sets and gaps |
| OpenSubtitles text, Leipzig sentences, RNC examples | Real usage. | Subtitle copyright is murky; RNC not open | Risky | Avoid as displayed content |

## 3. Why Wiktionary directly rather than OpenRussian

OpenRussian is good and Vadim has used it before, but for this rebuild:

1. **Reproducibility.** The plan requires seeding from a fresh clone with checksums. OpenRussian is only exported by hand from a web UI, so every refresh is a manual step. Wiktionary extracts can be fetched by a script.
2. **It's mostly Wiktionary already**, plus Tatoeba. Going to the sources gives fresher data, per-sense glosses, examples tied to senses, IPA and a clean licence chain.
3. **Licence clarity.** OpenRussian says "CC BY-SA" without a version and mixes in Dicipedia translations whose own terms aren't stated.

The cost is that the wiktextract JSON is large (about 1 GB for Russian) and needs a proper import step in M1 rather than a few CSVs. A one-off OpenRussian export is still useful as a sanity check (e.g. diff our top 5,000 against theirs) but nothing ships from it.

## 4. What share-alike means for a paid app

Using CC BY-SA data in a paid app is allowed. In practice:

- An in-app **Sources & licences** screen credits Wiktionary contributors, Tatoeba, wordfreq and OpenCorpora, with licence links.
- The **dictionary content we derive** from SA sources (forms, glosses we keep from Wiktionary) is itself CC BY-SA, so anyone could reuse that part of our database. Our code, design, scheduling and learner data are unaffected.
- Content **we write ourselves** (editor-written glosses, M9 sentences, curated sets, notes) stays ours. The schema should record a `source` and `licence` on each sense, form set and sentence so this line stays clear and attribution can be generated.
- Tatoeba is CC BY without share-alike: attribution per sentence (author + id) is enough.

## 5. Decisions for Vadim

1. **Accept CC BY-SA data** with the attribution screen and the per-row `source`/`licence` field. *Recommended: yes.* The only no-SA route is writing every gloss and form table ourselves.
2. **Dictionary core:** English Wiktionary via wiktextract (*recommended*) or OpenRussian exports.
3. **Frequency:** wordfreq `ru`, lemmatised with pymorphy3 (*recommended*), with OpenSubtitles counts as an optional spoken-register check.
4. **Sentences:** Wiktionary examples + filtered Tatoeba pairs now, M9-written sentences later (*recommended*).
5. **How inputs are pinned.** Kaikki and Tatoeba replace their files weekly, so a URL plus checksum breaks within days. *Recommended:* the fetch script downloads once, we keep that snapshot in an R2 bucket we own, and the repo commits the manifest (URL, date, SHA-256) plus small derived files (the top-N lemma list). Large raw dumps are never committed to git.
6. **Seed size for MVP:** top 5,000 lemmas, with all forms for those only (*recommended*); larger later.

## 6. Next step after the decisions

Write `scripts/seed/fetch` (sources → pinned snapshot with checksums) and the manifest, and update `docs/plan.md` §4 Content with the decisions. M1 then builds the content schema and import on top.
