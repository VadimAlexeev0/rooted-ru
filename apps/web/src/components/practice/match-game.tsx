import {
  clock,
  firstTry,
  practiceProps,
} from "@rooted-ru/client/practice/match";
import type { MatchSide, MatchState } from "@rooted-ru/client/practice/match";
import { useMatchRound } from "@rooted-ru/client/practice/use-match-round";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { Check, Loader2, Shuffle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { analytics } from "@/lib/analytics";
import { client } from "@/utils/orpc";

type Tone = "idle" | "selected" | "wrong" | "matched";

const TILE: Record<Tone, string> = {
  idle: "bg-card border-transparent hover:border-primary/40",
  matched: "bg-primary/8 border-transparent opacity-40",
  selected: "bg-primary/12 border-primary",
  wrong: "bg-forgot/10 border-forgot",
};

const SHAKE: Keyframe[] = [
  { transform: "translateX(0)" },
  { transform: "translateX(-7px)" },
  { transform: "translateX(7px)" },
  { transform: "translateX(-4px)" },
  { transform: "translateX(0)" },
];

function toneOf(state: MatchState, side: MatchSide, id: number): Tone {
  if (state.matched.includes(id)) {
    return "matched";
  }
  if (state.selected?.side === side && state.selected.id === id) {
    return "selected";
  }
  const wrongId =
    side === "word" ? state.wrong?.wordId : state.wrong?.meaningId;
  return wrongId === id ? "wrong" : "idle";
}

/** One tile. It shakes when it was part of the latest wrong pair. */
function Tile({
  children,
  label,
  onPick,
  shake,
  tone,
}: {
  children: ReactNode;
  label: string;
  onPick: () => void;
  shake: number;
  tone: Tone;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (shake > 0 && !reduced) {
      ref.current?.animate(SHAKE, { duration: 240, easing: "ease-out" });
    }
  }, [shake]);
  return (
    <button
      aria-label={label}
      aria-pressed={tone === "selected"}
      className={cn(
        "focus-visible:ring-ring flex min-h-20 items-center rounded-xl border-2 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
        TILE[tone]
      )}
      disabled={tone === "matched"}
      onClick={onPick}
      ref={ref}
      type="button"
    >
      {children}
    </button>
  );
}

/** Counts up from the deal; the round never times out. */
function Timer({ state }: { state: MatchState }) {
  const [now, setNow] = useState(() => Date.now());
  const running = state.finishedAt === null && state.words.length > 0;
  useEffect(() => {
    if (!running) {
      return;
    }
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return (
    <span className="text-muted-foreground text-sm font-medium tabular-nums">
      {clock((state.finishedAt ?? now) - state.startedAt)}
    </span>
  );
}

function Board({
  pick,
  state,
}: {
  state: MatchState;
  pick: (side: MatchSide, id: number) => void;
}) {
  const byId = new Map(state.words.map((w) => [w.id, w]));
  return (
    <div className="grid grid-cols-2 gap-3">
      {state.wordOrder.map((wordId, index) => {
        const word = byId.get(wordId);
        const meaningId = state.meaningOrder[index] ?? wordId;
        const meaning = byId.get(meaningId);
        if (!word || !meaning) {
          return null;
        }
        return [
          <Tile
            key={`w${wordId}`}
            label={word.lemma}
            onPick={() => pick("word", wordId)}
            shake={
              state.wrong?.wordId === wordId ? (state.misses[wordId] ?? 0) : 0
            }
            tone={toneOf(state, "word", wordId)}
          >
            <Stressed className="font-headword text-2xl/9" text={word.lemma} />
          </Tile>,
          <Tile
            key={`m${meaningId}`}
            label={meaning.gloss}
            onPick={() => pick("meaning", meaningId)}
            shake={
              state.wrong?.meaningId === meaningId
                ? (state.misses[meaningId] ?? 0)
                : 0
            }
            tone={toneOf(state, "meaning", meaningId)}
          >
            <span className="line-clamp-3 text-[15px]/5">{meaning.gloss}</span>
          </Tile>,
        ];
      })}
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

/** Match (product spec §7.10): pair words with meanings, logged as practice. */
export function MatchGame() {
  const { again, game, load, pick } = useMatchRound({
    client,
    onFinished: (finished) =>
      analytics().track("practice_round_finished", practiceProps(finished)),
  });
  const total = game.words.length;
  const done = game.matched.length;

  return (
    <div className="mx-auto flex min-h-svh max-w-xl flex-col gap-6 px-4 pt-3 pb-6 sm:px-6">
      <div className="flex h-12 items-center gap-3">
        <Button
          aria-label="Close"
          nativeButton={false}
          render={<Link to="/today" />}
          size="icon"
          variant="ghost"
        >
          <X />
        </Button>
        <div aria-hidden className="flex flex-1 gap-1.5">
          {game.words.map((w, index) => (
            <span
              className={cn(
                "h-1.5 flex-1 rounded-full",
                index < done ? "bg-primary" : "bg-muted"
              )}
              key={w.id}
            />
          ))}
        </div>
        <span className="sr-only" aria-live="polite">
          {done} of {total} matched
        </span>
        <div className="min-w-12 text-right">
          {load === "ready" ? <Timer state={game} /> : null}
        </div>
      </div>

      {load === "loading" ? (
        <div className="grid flex-1 place-items-center">
          <Loader2 className="text-muted-foreground size-6 animate-spin" />
        </div>
      ) : null}
      {load === "empty" ? (
        <Notice
          body="Match uses words you’ve studied. A round or two of study and it’s ready."
          title="Study a few words first"
        >
          <Button nativeButton={false} render={<Link to="/today" />} size="lg">
            Back to Today
          </Button>
        </Notice>
      ) : null}
      {load === "locked" ? (
        <Notice
          body="Match and the other practice games come with Rooted Premium. Your reviews and new words stay free."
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
      ) : null}
      {load === "error" ? (
        <Notice
          body="Check your connection and try again."
          title="Couldn’t deal a round"
        >
          <Button onClick={again} size="lg">
            Try again
          </Button>
        </Notice>
      ) : null}
      {load === "ready" && game.finishedAt === null ? (
        <>
          <header className="grid gap-1">
            <h1 className="font-headword text-[32px]/[1.5]">Match</h1>
            <p className="text-muted-foreground">
              Pick a word, then its meaning.
            </p>
          </header>
          <Board pick={pick} state={game} />
        </>
      ) : null}
      {load === "ready" && game.finishedAt !== null ? (
        <div className="grid flex-1 content-center gap-8 text-center">
          <div aria-live="polite" className="grid justify-items-center gap-3">
            <span className="bg-primary/12 text-primary grid size-16 place-items-center rounded-full">
              <Check className="size-7" />
            </span>
            <h1 className="font-headword text-[40px]/[1.5]">All matched.</h1>
            <p className="text-muted-foreground text-lg">
              {firstTry(game)} of {total} right first time, in{" "}
              {clock(game.finishedAt - game.startedAt)}.
            </p>
            <p className="text-muted-foreground text-sm">
              Practice is just for fun. It doesn’t change when words come back.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button onClick={again} size="xl">
              <Shuffle /> Play again
            </Button>
            <Button
              nativeButton={false}
              render={<Link to="/today" />}
              size="xl"
              variant="secondary"
            >
              Done
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
