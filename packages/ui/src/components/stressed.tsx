import { splitStress, stripStress, syllableCount } from "@rooted-ru/content";

import { cn } from "../lib/utils";

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth"];
const VOWELS = /[аеёиоуыэюя]/giu;

/** "ходи́ть, stress on the second syllable", for screen readers. */
function stressLabel(word: string): string | undefined {
  const segments = splitStress(word);
  const stressedAt = segments.findIndex((s) => s.stressed);
  if (stressedAt === -1 || syllableCount(word) < 2) {
    return undefined;
  }
  const before = segments
    .slice(0, stressedAt)
    .map((s) => s.text)
    .join("");
  const syllable = (before.match(VOWELS)?.length ?? 0) + 1;
  const ordinal = ORDINALS[syllable - 1] ?? `${syllable}th`;
  return `${stripStress(word)}, stress on the ${ordinal} syllable`;
}

/**
 * Russian text with its stressed vowels marked twice over: the acute accent
 * and the stress colour, so stress reads at a glance and in greyscale
 * (design system §4). ё carries no extra mark; it is always stressed.
 */
export function Stressed({
  className,
  text,
}: {
  className?: string;
  text: string;
}) {
  const label = /\s/u.test(text.trim()) ? undefined : stressLabel(text);
  const marked = (
    <span aria-hidden={label ? true : undefined}>
      {splitStress(text).map((segment, index) =>
        segment.stressed ? (
          <span className="text-stress" key={index}>
            {segment.text}
            {/ё/iu.test(segment.text) ? "" : "́"}
          </span>
        ) : (
          segment.text
        )
      )}
    </span>
  );
  return (
    <span className={cn(className)} lang="ru">
      {marked}
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
