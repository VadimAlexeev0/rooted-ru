"""Build seed/data/lemma-frequency.tsv from written and spoken word-form lists.

Two inputs, each a list of word forms with frequencies:

- wordfreq's Russian list, which blends Wikipedia, news, web text, books,
  Twitter, Reddit and subtitles, so leans written;
- the OpenSubtitles 2018 frequency list (seed/.cache, pinned in sources.json),
  which is film and TV dialogue, so spoken.

Each form is lemmatised with pymorphy3 (OpenCorpora dictionary); its frequency
is split across the possible parses by pymorphy3's score and summed per
(lemma, part of speech). pymorphy3's scores ignore context, so where
data/form-tags.tsv (tag_forms.py: Tatoeba tagged in context) has seen a form
often enough, the parses are weighted by how the form was actually used:
"есть" goes mostly to быть, "стали" mostly to стать, "уж" to the particle. The two lists are then blended evenly in log space (the mean of the
two Zipf values), so a lemma has to be common in speech or in writing, and is
ranked highest when it's common in both. Learners need the spoken core
(привет, спасибо, извините) that written text underrates, and the written
vocabulary that dialogue underrates.

Usage:
    uv run --with-requirements seed/requirements.txt seed/scripts/build_lemma_frequency.py
"""

import math
import re
import sys
from collections import defaultdict
from importlib.metadata import version
from pathlib import Path

import pymorphy3
import wordfreq

FORMS = 200_000
LEMMAS = 30_000
SEED = Path(__file__).resolve().parent.parent
OUT = SEED / "data" / "lemma-frequency.tsv"
SUBTITLES = SEED / ".cache" / "opensubtitles-ru-full.txt"
FORM_TAGS = SEED / "data" / "form-tags.tsv"
CYRILLIC = re.compile(r"^[а-яё]+(-[а-яё]+)*$")
# Zipf given to a lemma one list doesn't have: just below that list's
# 200,000th form, so a missing side costs about as much as a very rare one.
FLOOR_ZIPF = 1.5

# pymorphy3 POS -> the coarse POS we store.
POS = {
	"NOUN": "noun",
	"ADJF": "adj",
	"ADJS": "adj",
	"COMP": "adj",
	"VERB": "verb",
	"INFN": "verb",
	"PRTF": "verb",
	"PRTS": "verb",
	"GRND": "verb",
	"NUMR": "num",
	"ADVB": "adv",
	"NPRO": "pron",
	"PRED": "pred",
	"PREP": "prep",
	"CONJ": "conj",
	"PRCL": "part",
	"INTJ": "intj",
}
# UD parts of speech (from the tagger) that confirm each of ours. The tagger
# calls many particles and conjunctions adverbs (конечно, однако).
CONFIRMS = {
	"adj": {"ADJ", "DET"},
	"adv": {"ADV"},
	"conj": {"CCONJ", "SCONJ", "ADV"},
	"intj": {"INTJ", "ADV"},
	"noun": {"NOUN", "PROPN"},
	"num": {"NUM"},
	"part": {"PART", "ADV"},
	"pred": {"ADV", "VERB"},
	"prep": {"ADP"},
	"pron": {"PRON", "DET"},
	"verb": {"VERB", "AUX"},
}
# Tagged uses a form needs before they override pymorphy3's scores, and the
# share of them that must match one of pymorphy3's parses.
MIN_TAGGED = 5
MIN_COVERED = 0.6
# pymorphy3's score counts as this many tagged uses, so a parse the tagger
# never chose keeps a little weight.
PRIOR_USES = 0.5
# Lemmas OpenCorpora files under a form learners never use: деньги under the
# archaic singular деньга.
LEMMA_FIXES = {("деньга", "noun"): "деньги"}
# Short adjectives that are words of their own: до́лжен (must) is a
# dictionary headword, до́лжный (due, proper) a different, rarer one.
SHORT_FORM_LEMMAS = {"должный": "должен"}
# Verb forms that are also words of their own (Wiktionary gives them as
# particles or adverbs), with the share of their uses that are the word:
# "давай пойдём" (let's), "значит" (so), "кажется" (it seems). Neither
# OpenCorpora nor the tagger separates them, so the shares are estimates.
LEXICALISED = {
	"давай": ("part", 0.7),
	"давайте": ("part", 0.7),
	"значит": ("part", 0.6),
	"кажется": ("part", 0.6),
	"пожалуй": ("adv", 0.9),
	"скажем": ("adv", 0.3),
	"господи": ("intj", 1.0),
}
# proper_share is the share of a lemma's frequency from parses tagged as
# names, places or organisations; the content build uses it to tell Россия
# from россия and Германия from германий.
PROPER = {"Name", "Surn", "Patr", "Geox", "Orgn", "Trad"}


def wordfreq_forms():
	for form in wordfreq.top_n_list("ru", FORMS, wordlist="large"):
		yield form, wordfreq.word_frequency(form, "ru", wordlist="large")


def subtitle_forms():
	rows = []
	with SUBTITLES.open(encoding="utf-8") as f:
		for line in f:
			form, _, count = line.rstrip("\n").rpartition(" ")
			if form and count.isdigit():
				rows.append((form, int(count)))
	total = sum(count for _, count in rows)
	rows.sort(key=lambda row: -row[1])
	for form, count in rows[:FORMS]:
		yield form, count / total


def load_form_tags() -> dict[str, list[tuple[str, str, int]]]:
	tags: dict[str, list[tuple[str, str, int]]] = defaultdict(list)
	with FORM_TAGS.open(encoding="utf-8") as f:
		for line in f:
			if line.startswith("#") or line.startswith("form\t"):
				continue
			form, lemma, pos, count = line.rstrip("\n").split("\t")
			tags[form].append((lemma.replace("ё", "е"), pos, int(count)))
	return tags


def parse_weights(morph, form: str, form_tags: dict) -> list[tuple[object, float]]:
	"""pymorphy3's parses of a form with their weights, summing to 1.

	Parses are grouped by (lemma, our part of speech). Where the tagger has
	seen the form often enough, each group is weighted by the tagged uses that
	confirm it, plus a little of pymorphy3's own score; otherwise by
	pymorphy3's score alone.

	The tagger follows Universal Dependencies and calls predicatives short
	adjectives: "мне трудно" is трудный, "мне нужно" is нужный. When a form
	has an adverb or predicative parse besides the short adjective, those
	uses are split between them by pymorphy3's scores, which know трудно is
	mostly the adverb.
	"""
	parses = [p for p in morph.parse(form) if p.tag.POS in POS]
	if not parses:
		return []

	def group(p) -> tuple[str, str]:
		return (p.normal_form.replace("ё", "е"), POS[p.tag.POS])

	score: dict[tuple[str, str], float] = defaultdict(float)
	for p in parses:
		score[group(p)] += p.score
	weight = dict(score)
	tagged = form_tags.get(form, [])
	uses = sum(count for _, _, count in tagged)
	if uses >= MIN_TAGGED:
		support: dict[tuple[str, str], float] = defaultdict(float)
		adjectives = {g[0] for g in score if g[1] == "adj"}
		adverbial = [g for g in score if g[1] in ("adv", "pred")]
		# тот, этот, весь are adjectives to pymorphy3 (Apro) and pronouns or
		# determiners to the tagger.
		pronominal = {group(p) for p in parses if "Apro" in p.tag}
		# The tagger gives выборы and часы the singular's lemma; pymorphy3
		# knows the plural-only nouns.
		plural_only = {group(p) for p in parses if "Pltm" in p.tag}

		def confirms(g: tuple[str, str], pos: str) -> bool:
			return pos in CONFIRMS[g[1]] or (pos == "PRON" and g in pronominal)

		for lemma, pos, count in tagged:
			if pos == "ADJ" and lemma in adjectives and adverbial:
				shared = [(lemma, "adj"), *adverbial]
			else:
				shared = [g for g in score if (lemma == g[0] or g in plural_only) and confirms(g, pos)]
				# The tagger's lemma is sometimes just the form ("том" for
				# тот); then the part of speech decides.
				if not shared:
					shared = [g for g in score if confirms(g, pos)]
			total = sum(score[g] for g in shared)
			for g in shared:
				support[g] += count * score[g] / total if total else 0
		if sum(support.values()) >= MIN_COVERED * uses:
			weight = {g: support[g] + PRIOR_USES * score[g] for g in score}
	total = sum(weight.values())
	if not total:
		return []
	return [(p, weight[group(p)] * (p.score / score[group(p)] if score[group(p)] else 0) / total) for p in parses]


def superlative_lemma(p, form: str) -> str:
	"""The superlative's own headword: лучший, not хороший.

	pymorphy3 files superlatives under the positive adjective, but лу́чший,
	вы́сший and ближа́йший are dictionary words learners meet on their own.
	"""
	heads = [x.word for x in p.lexeme if {"Supr", "masc", "sing", "nomn"} <= x.tag.grammemes]

	def shared_prefix(word: str) -> int:
		n = 0
		while n < min(len(word), len(form)) and word[n] == form[n]:
			n += 1
		return n

	return max(heads, key=lambda w: (shared_prefix(w), -len(w)), default=p.normal_form)


def row_key(p, form: str) -> tuple[str, str]:
	"""The (lemma, part of speech) a parse of a form counts towards."""
	key = (p.normal_form, POS[p.tag.POS])
	if key in LEMMA_FIXES:
		return (LEMMA_FIXES[key], key[1])
	if p.tag.POS == "ADJS" and p.normal_form in SHORT_FORM_LEMMAS:
		return (SHORT_FORM_LEMMAS[p.normal_form], "adj")
	if p.tag.POS == "ADJF" and "Supr" in p.tag:
		return (superlative_lemma(p, form), "adj")
	return key


def lemmatise(morph, forms, form_tags):
	"""Per (lemma, pos): frequency, distinct forms, frequency from name parses."""
	freq: dict[tuple[str, str], float] = defaultdict(float)
	count: dict[tuple[str, str], int] = defaultdict(int)
	proper: dict[tuple[str, str], float] = defaultdict(float)
	for form, f in forms:
		form = form.lower()
		if not CYRILLIC.match(form):
			continue
		if form in LEXICALISED:
			pos, share = LEXICALISED[form]
			freq[(form, pos)] += f * share
			count[(form, pos)] += 1
			f *= 1 - share
		for p, weight in parse_weights(morph, form, form_tags):
			key = row_key(p, form)
			share = f * weight
			freq[key] += share
			count[key] += 1
			if PROPER & p.tag.grammemes:
				proper[key] += share
	return freq, count, proper


def zipf(f: float) -> float:
	return math.log10(f * 1e9) if f > 0 else FLOOR_ZIPF


def main() -> None:
	morph = pymorphy3.MorphAnalyzer()
	form_tags = load_form_tags()
	written, written_forms, written_proper = lemmatise(morph, wordfreq_forms(), form_tags)
	spoken, spoken_forms, spoken_proper = lemmatise(morph, subtitle_forms(), form_tags)

	rows = []
	for key in written.keys() | spoken.keys():
		w, s = written.get(key, 0.0), spoken.get(key, 0.0)
		zw, zs = max(zipf(w), FLOOR_ZIPF), max(zipf(s), FLOOR_ZIPF)
		# wordfreq splits words at hyphens, so it can't count что-то or из-за;
		# the subtitles can.
		blended = zs if "-" in key[0] and not w else (zw + zs) / 2
		proper_share = (written_proper.get(key, 0.0) + spoken_proper.get(key, 0.0)) / (w + s)
		forms = max(written_forms.get(key, 0), spoken_forms.get(key, 0))
		rows.append((key, blended, zw, zs, forms, proper_share))
	ranked = sorted(rows, key=lambda r: (-r[1], r[0]))[:LEMMAS]

	OUT.parent.mkdir(parents=True, exist_ok=True)
	with OUT.open("w", encoding="utf-8", newline="\n") as out:
		out.write(
			f"# Generated by seed/scripts/build_lemma_frequency.py from wordfreq {version('wordfreq')} (CC BY-SA 4.0)\n"
			"# and the OpenSubtitles 2018 list by Hermit Dave (CC BY-SA 4.0), lemmatised with\n"
			"# data/form-tags.tsv (Tatoeba tagged in context) and\n"
			f"# pymorphy3 {version('pymorphy3')} and OpenCorpora dictionary {version('pymorphy3-dicts-ru')} (CC BY-SA 3.0).\n"
			"# zipf is the mean of zipf_written (wordfreq) and zipf_spoken (subtitles). Do not edit by hand.\n"
		)
		out.write("rank\tlemma\tpos\tzipf\tzipf_written\tzipf_spoken\tforms\tproper_share\n")
		for rank, ((lemma, pos), z, zw, zs, forms, proper_share) in enumerate(ranked, start=1):
			out.write(f"{rank}\t{lemma}\t{pos}\t{z:.2f}\t{zw:.2f}\t{zs:.2f}\t{forms}\t{proper_share:.2f}\n")
	print(f"wrote {len(ranked)} lemmas to {OUT}", file=sys.stderr)


if __name__ == "__main__":
	main()
