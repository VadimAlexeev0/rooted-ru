import { MODE_COPY } from "@rooted-ru/client/practice/modes";
import type { PracticeMode } from "@rooted-ru/client/practice/modes";
import type { RoundLoad } from "@rooted-ru/client/practice/use-practice-round";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { Check, LayoutGrid, Loader2, Shuffle, X } from "lucide-react";
import type { ReactNode } from "react";

// The frame every practice mode plays in (docs/practice-modes.md): close,
// progress and a corner slot on top; the loading, empty, locked and error
// notices; and the finish screen with its recap.

export function PracticeFrame({
  children,
  corner,
  done,
  total,
}: {
  children: ReactNode;
  /** Right of the progress bar: the timer, or "3 of 10". */
  corner?: ReactNode;
  done: number;
  total: number;
}) {
  return (
    <div className="mx-auto flex min-h-svh max-w-xl flex-col gap-6 px-4 pt-3 pb-6 sm:px-6 lg:max-w-2xl">
      <div className="flex h-12 items-center gap-3">
        <Button
          aria-label="Close"
          nativeButton={false}
          render={<Link to="/practice" />}
          size="icon"
          variant="ghost"
        >
          <X />
        </Button>
        <div
          aria-hidden
          className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full"
        >
          <div
            className="bg-primary h-full rounded-full transition-[width] duration-300"
            style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }}
          />
        </div>
        <span className="sr-only" aria-live="polite">
          {done} of {total}
        </span>
        <div className="text-muted-foreground min-w-12 text-right text-sm font-medium tabular-nums">
          {corner}
        </div>
      </div>
      {children}
    </div>
  );
}

function Notice({
  body,
  children,
  title,
}: {
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <div className="grid flex-1 content-center gap-6 text-center">
      <div className="grid gap-2">
        <h1 className="font-headword text-3xl/[1.5]">{title}</h1>
        <p className="text-muted-foreground">{body}</p>
      </div>
      <div className="flex justify-center">{children}</div>
    </div>
  );
}

/** Everything but a round in play. Null once the round is ready. */
export function RoundNotice({
  again,
  load,
  mode,
}: {
  load: RoundLoad;
  mode: PracticeMode;
  again: () => void;
}) {
  if (load === "loading") {
    return (
      <div className="grid flex-1 place-items-center">
        <Loader2 className="text-muted-foreground size-6 animate-spin" />
      </div>
    );
  }
  if (load === "empty") {
    return (
      <Notice
        body={`${MODE_COPY[mode].needs} Each round is built from words you’ve studied.`}
        title="Not enough words yet"
      >
        <Button nativeButton={false} render={<Link to="/practice" />} size="lg">
          Other games
        </Button>
      </Notice>
    );
  }
  if (load === "locked") {
    return (
      <Notice
        body="Practice games come with Rooted Premium. Your reviews and new words stay free."
        title="Practice is part of Premium"
      >
        <Button
          nativeButton={false}
          render={<Link search={{ from: "practice" }} to="/premium" />}
          size="lg"
        >
          See Premium
        </Button>
      </Notice>
    );
  }
  if (load === "error") {
    return (
      <Notice
        body="Check your connection and try again."
        title="Couldn’t deal a round"
      >
        <Button onClick={again} size="lg">
          Try again
        </Button>
      </Notice>
    );
  }
  return null;
}

export interface RecapItem {
  key: string;
  slug: string;
  ru: string;
  en: string | null;
}

/** The end of a round: the score, what to look at again, and what next. */
export function Finished({
  again,
  line,
  recap,
  title,
}: {
  title: string;
  line: string;
  recap: RecapItem[];
  again: () => void;
}) {
  return (
    <div className="grid flex-1 content-center gap-8">
      <div
        aria-live="polite"
        className="grid justify-items-center gap-3 text-center"
      >
        <span className="bg-primary/12 text-primary grid size-16 place-items-center rounded-full">
          <Check className="size-7" />
        </span>
        <h1 className="font-headword text-[40px]/[1.5]">{title}</h1>
        <p className="text-muted-foreground text-lg">{line}</p>
        <p className="text-muted-foreground text-sm">
          Practice doesn’t change when words come back.
        </p>
      </div>
      {recap.length > 0 ? (
        <section className="grid gap-2">
          <h2 className="text-muted-foreground px-1 text-[13px] font-semibold">
            Worth another look
          </h2>
          <ul className="bg-card divide-border grid divide-y rounded-2xl">
            {recap.map((item) => (
              <li key={item.key}>
                <Link
                  className="hover:bg-foreground/[0.03] focus-visible:ring-ring/50 flex items-baseline gap-3 px-4 py-3 outline-none focus-visible:ring-2"
                  params={{ slug: item.slug }}
                  to="/words/$slug"
                >
                  <Stressed className="font-headword text-lg" text={item.ru} />
                  {item.en ? (
                    <span className="text-muted-foreground min-w-0 flex-1 truncate text-[15px]">
                      {item.en}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Button onClick={again} size="xl">
          <Shuffle /> Play again
        </Button>
        <Button
          nativeButton={false}
          render={<Link to="/practice" />}
          size="xl"
          variant="secondary"
        >
          <LayoutGrid /> Other games
        </Button>
      </div>
    </div>
  );
}

/** A mode's title and instruction above the board or question. */
export function ModeHeading({ mode }: { mode: PracticeMode }) {
  return (
    <header className="grid gap-1">
      <h1 className="font-headword text-[28px]/[1.4] sm:text-[32px]/[1.5]">
        {MODE_COPY[mode].title}
      </h1>
      <p className={cn("text-muted-foreground")}>{MODE_COPY[mode].ask}</p>
    </header>
  );
}
