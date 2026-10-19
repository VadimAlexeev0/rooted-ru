import type { CardWord } from "@rooted-ru/client/api";
import type { Graded } from "@rooted-ru/client/study/state";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useState } from "react";

import { labelText } from "../word-labels";

const VERDICT = {
  exact: { line: "Right.", tone: "text-stage-solid" },
  slip: { line: "Nearly. Here’s the word.", tone: "text-stress" },
  wrong: { line: "Here’s the word.", tone: "text-forgot" },
} as const;

/**
 * A Type card (spec §4.2): the meaning, and the learner types the Russian.
 * Stress marks and ё never matter; Latin letters work for anyone without
 * a Russian keyboard. The server grades it, then the word is shown.
 */
export function TypeCard({
  busy,
  feedback,
  onAdvance,
  onSubmit,
  word,
}: {
  word: CardWord;
  busy: boolean;
  feedback: { typed: string | null; result: Graded } | null;
  onSubmit: (typed: string) => void;
  onAdvance: () => void;
}) {
  const [typed, setTyped] = useState("");
  const verdict = feedback?.result.typed
    ? VERDICT[feedback.result.typed]
    : null;
  return (
    <>
      <div className="grid justify-items-center gap-2 pt-4 text-center sm:pt-8">
        <p className="text-muted-foreground text-[15px]">
          {labelText(word) || "In Russian"}
        </p>
        <p
          className={cn(
            "font-semibold text-balance",
            (word.senses[0]?.length ?? 0) > 40
              ? "text-[22px]/[30px]"
              : "text-[28px]/[36px]"
          )}
        >
          {word.senses[0] ?? "?"}
        </p>
        {word.senses.length > 1 ? (
          <p className="text-muted-foreground text-[15px]">
            {word.senses.slice(1).join("; ")}
          </p>
        ) : null}
      </div>
      {feedback && verdict ? (
        <div className="animate-in fade-in slide-in-from-bottom-2 grid justify-items-center gap-1 text-center duration-200">
          <p className={cn("text-[15px] font-semibold", verdict.tone)}>
            {verdict.line}
          </p>
          <p className="font-headword text-[48px]/[1.4]">
            <Stressed text={word.lemma} />
          </p>
          {feedback.result.typed === "exact" ? null : (
            <p className="text-muted-foreground text-[15px]">
              You typed{" "}
              <span className="text-foreground font-medium" lang="ru">
                {feedback.typed?.trim() || "nothing"}
              </span>
            </p>
          )}
        </div>
      ) : null}
      <div className="mt-auto grid gap-3">
        {feedback ? (
          <Button onClick={onAdvance} size="xl">
            Continue
          </Button>
        ) : (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (typed.trim()) {
                onSubmit(typed);
              }
            }}
          >
            <label className="grid min-w-0 gap-2">
              <span className="sr-only">The Russian word</span>
              <input
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                // The card's one control; it's what the learner came to do.
                // oxlint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                className="bg-background focus-visible:ring-ring/50 font-headword h-16 w-full min-w-0 rounded-2xl border px-5 text-center text-[26px] outline-none focus-visible:ring-2"
                disabled={busy}
                lang="ru"
                onChange={(event) => setTyped(event.target.value)}
                placeholder="по-русски"
                spellCheck={false}
                value={typed}
              />
              <span className="text-muted-foreground text-center text-[13px]">
                Latin letters work too. Stress marks don’t matter.
              </span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <Button
                disabled={busy}
                onClick={() => onSubmit("")}
                size="xl"
                type="button"
                variant="outline"
              >
                I don’t know
              </Button>
              <Button disabled={busy || !typed.trim()} size="xl" type="submit">
                Check
              </Button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
