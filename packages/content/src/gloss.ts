// Short glosses for cards, choices and lists. Seed glosses come from
// Wiktionary, where a first sense can be a whole definition: "Siberia (the
// region of Russia in Asia, stretching …)". A learner needs "Siberia". The
// full text stays on word detail; this is what fits on a card.

/**
 * A Wiktionary grammar heading standing in as a sense, like "[with
 * prepositional]" before the senses that take that case. It is not a
 * meaning: cards skip it and word detail shows it as a subheading.
 */
export const isGrammarHeading = (gloss: string): boolean =>
  /^\[[^\]]*\]$/u.test(gloss.trim());

/** Longest short gloss before alternatives are dropped. */
const MAX_LENGTH = 44;
/** Most comma-separated alternatives kept. */
const MAX_ALTERNATIVES = 4;

/** Drops (…) and […] asides, nested ones included. */
function withoutAsides(text: string): string {
  let out = "";
  let depth = 0;
  for (const char of text) {
    if (char === "(" || char === "[") {
      depth += 1;
    } else if ((char === ")" || char === "]") && depth > 0) {
      depth -= 1;
    } else if (depth === 0) {
      out += char;
    }
  }
  return out;
}

const tidy = (text: string) =>
  text
    .replaceAll(/\s+/gu, " ")
    .replaceAll(/\s+(?<mark>[,;.:])/gu, "$<mark>")
    .replaceAll(/[,;:]+\s*$/gu, "")
    .replaceAll(/^[\s,;:]+/gu, "")
    .trim();

/** "Translated as "this" or "that"": the quoted renderings, if any. */
function quotedRenderings(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(/["“](?<quoted>[^"”]+)["”]/gu)) {
    const quoted = match.groups?.quoted?.trim() ?? "";
    // Skip patterns like "it was [this] that" and long phrases.
    if (quoted && !/[[\]…]/u.test(quoted) && quoted.split(" ").length <= 3) {
      out.push(quoted);
    }
  }
  return [...new Set(out)];
}

const NAME =
  /^an? (?:(?<kind>male|female) )?(?:Russian )?(?<what>given name|surname|patronymic),?\s*/iu;

/** Keeps whole alternatives while the gloss fits. */
function fewAlternatives(text: string): string {
  const parts = [
    ...new Set(
      text
        .split(/,\s*/u)
        .map((part) => part.trim())
        .filter(Boolean)
    ),
  ];
  let out = parts[0] ?? "";
  for (const part of parts.slice(1, MAX_ALTERNATIVES)) {
    if (out.length + part.length + 2 > MAX_LENGTH) {
      break;
    }
    out += `, ${part}`;
  }
  return out;
}

/**
 * A card-sized gloss: asides and grammar notes dropped, a few
 * alternatives kept, names said plainly ("Lenin (surname)"), and usage
 * notes reduced to the translations they quote.
 */
export function shortGloss(gloss: string): string {
  const full = tidy(gloss);
  let text = tidy(withoutAsides(full)).replace(/\.$/u, "");

  const name = NAME.exec(text);
  if (name?.groups) {
    const rest = text.slice(name[0].length);
    const [first = ""] = rest.split(/,| or | equivalent /u);
    const what = name.groups.what?.toLowerCase() ?? "name";
    const label =
      what === "given name"
        ? `${name.groups.kind ? `${name.groups.kind.toLowerCase()} ` : ""}name`
        : what;
    return first.trim() ? `${first.trim()} (${label})` : full;
  }

  // A usage note ("Generic demonstrative pronoun. Translated as …"):
  // keep the renderings it quotes.
  const quoted = quotedRenderings(full);
  if (/^[A-Z]/u.test(text) && quoted.length > 0 && text.length > MAX_LENGTH) {
    return fewAlternatives(quoted.join(", "));
  }

  // A run-on note after a semicolon is a different use; the first is the
  // gloss.
  [text = ""] = text.split(/;\s*/u);
  text = fewAlternatives(text);
  return text || full;
}
