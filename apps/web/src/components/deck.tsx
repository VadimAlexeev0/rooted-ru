import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import type { ReactNode } from "react";

/** A card resting on two more, so a round reads as a deck (deck redesign). */
export function DeckStack({
  children,
  className,
  layers = true,
}: {
  children: ReactNode;
  className?: string;
  /** The peeking cards underneath; off when nothing is left to deal. */
  layers?: boolean;
}) {
  return (
    <div className={cn("relative", layers && "pb-3.5", className)}>
      {layers ? (
        <>
          <div
            aria-hidden
            className="bg-foreground/[0.06] absolute inset-x-6 bottom-0 h-10 rounded-3xl"
          />
          <div
            aria-hidden
            className="bg-foreground/[0.04] absolute inset-x-3 bottom-[7px] h-10 rounded-3xl"
          />
        </>
      ) : null}
      <div className="bg-card relative grid gap-[18px] rounded-3xl p-[22px] shadow-[0_1px_2px_rgba(28,33,29,0.06),0_8px_24px_rgba(28,33,29,0.07)] sm:p-7">
        {children}
      </div>
    </div>
  );
}

// The last one still reads at 3:1 on the card, as large text should.
const FADE = [1, 1, 0.76, 0.62, 0.5] as const;

/**
 * The round's Russian headwords, fading as they go: what's in the deck,
 * never what it means (that's for the cards).
 */
export function Headwords({
  preview,
  total,
}: {
  preview: { lemma: string }[];
  total: number;
}) {
  const shown = preview.slice(0, FADE.length);
  const more = total - shown.length;
  return (
    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1" lang="ru">
      {shown.map((item, index) => (
        <span key={item.lemma} style={{ opacity: FADE[index] }}>
          <Stressed
            className="font-headword text-[31px] leading-[44px] sm:text-4xl sm:leading-[50px]"
            text={item.lemma}
          />
        </span>
      ))}
      {more > 0 ? (
        <span
          className="text-muted-foreground text-[17px] font-medium"
          lang="en"
        >
          +{more} more
        </span>
      ) : null}
    </p>
  );
}

/** "Today's round" on the left, "12 words · 4 min" on the right. */
export function DeckHeader({
  detail,
  title,
}: {
  title: string;
  detail?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {detail ? (
        <span className="text-muted-foreground text-[15px]">{detail}</span>
      ) : null}
    </div>
  );
}
