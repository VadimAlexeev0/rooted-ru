import { splitStress, stressLabel } from "@rooted-ru/content";

import { cn } from "../lib/utils";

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
  const label = stressLabel(text);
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
