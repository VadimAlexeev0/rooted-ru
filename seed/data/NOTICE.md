# Seed data licence

The files in this folder, and the example content in `seed/src/fixtures.ts`, are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The rest of the repository is not: see [`LICENSE`](../../LICENSE).

They're derived from these sources:

| Source | Licence | Used for |
| --- | --- | --- |
| [English Wiktionary](https://en.wiktionary.org) and [Russian Wiktionary](https://ru.wiktionary.org) contributors | CC BY-SA 4.0 (older revisions CC BY-SA 3.0 and GFDL) | Headwords, stress, forms, roots and usage examples behind the gold set and corrections |
| [Tatoeba](https://tatoeba.org) | CC BY 2.0 FR (some sentences CC0 1.0) | `form-tags.tsv`: how each word form is used in Tatoeba's Russian sentences |
| [OpenSubtitles](https://www.opensubtitles.org) frequencies, via [FrequencyWords](https://github.com/hermitdave/FrequencyWords) | CC BY-SA 4.0 | The spoken half of `lemma-frequency.tsv` |
| [wordfreq](https://github.com/rspeer/wordfreq), by Robyn Speer | Data CC BY-SA 4.0 | The written half of `lemma-frequency.tsv` |
| [OpenCorpora](https://opencorpora.org), through pymorphy3's dictionary | CC BY-SA 3.0 | Lemmatising forms for the frequency list |
| [OpenRussian](https://en.openrussian.org) | CC BY-SA 4.0 | Stress, gender and aspect where Wiktionary gives none, and the order of homographs |

Changes: the files are filtered, lemmatised, ranked, tagged and hand-checked by the scripts in `seed/scripts` and by hand, as `seed/README.md` describes. `seed/sources.json` pins each source's snapshot and licence.
