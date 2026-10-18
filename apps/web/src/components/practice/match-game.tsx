import {
  boardsMisses,
  boardsReducer,
  boardsTotal,
  clock,
  newBoards,
} from "@rooted-ru/client/practice/match";
import type {
  BoardsState,
  MatchSide,
  MatchState,
} from "@rooted-ru/client/practice/match";
import type {
  MatchBoard,
  PracticeMode,
} from "@rooted-ru/client/practice/modes";
import type { RoundResult } from "@rooted-ru/client/practice/use-practice-round";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  useEffectEvent,
} from "react";
import type { ReactNode } from "react";

import { Finished, ModeHeading, PracticeFrame } from "./practice-shell";

// Match and Root families (docs/practice-modes.md): boards of words and
// meanings, tap one of each to pair them, several boards a round.

type Tone = "idle" | "selected" | "wrong" | "matched";

const TILE: Record<Tone, string> = {
  idle: "bg-card border-transparent hover:border-primary/40",
  matched: "bg-primary/8 border-transparent opacity-40",
  selected: "bg-primary/12 border-primary",
  wrong: "bg-forgot/10 border-forgot",
};

// A shake that stays inside the tile's own box, so the board doesn't move.
const SHAKE: Keyframe[] = [
  { transform: "translateX(0)" },
  { transform: "translateX(-5px)" },
  { transform: "translateX(5px)" },
  { transform: "translateX(-2px)" },
  { transform: "translateX(0)" },
];

const LETTERS = "abcde";
/** How long a finished board stays up before the next one. */
const BOARD_BEAT_MS = 650;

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

function Tile({
  children,
  keyHint,
  label,
  onPick,
  shake,
  tone,
}: {
  children: ReactNode;
  keyHint: string;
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
      ref.current?.animate(SHAKE, { duration: 220, easing: "ease-out" });
    }
  }, [shake]);
  return (
    <button
      aria-label={label}
      aria-pressed={tone === "selected"}
      className={cn(
        "focus-visible:ring-ring relative flex min-h-20 items-center rounded-xl border-2 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
        TILE[tone]
      )}
      disabled={tone === "matched"}
      onClick={onPick}
      ref={ref}
      type="button"
    >
      <kbd className="text-muted-foreground absolute top-1.5 right-2 hidden font-sans text-[11px] uppercase lg:block">
        {keyHint}
      </kbd>
      {children}
    </button>
  );
}

/** Counts up from the deal; the round never times out. */
function Timer({ state }: { state: BoardsState }) {
  const [now, setNow] = useState(() => Date.now());
  const running = state.finishedAt === null;
  useEffect(() => {
    if (!running) {
      return;
    }
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return <>{clock((state.finishedAt ?? now) - state.startedAt)}</>;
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
        const found = byId.get(wordId);
        const meaningId = state.meaningOrder[index] ?? wordId;
        const meaning = byId.get(meaningId);
        if (!found || !meaning) {
          return null;
        }
        return [
          <Tile
            key={`w${wordId}`}
            keyHint={String(index + 1)}
            label={found.lemma}
            onPick={() => pick("word", wordId)}
            shake={
              state.wrong?.wordId === wordId ? (state.misses[wordId] ?? 0) : 0
            }
            tone={toneOf(state, "word", wordId)}
          >
            <Stressed className="font-headword text-2xl/9" text={found.lemma} />
          </Tile>,
          <Tile
            key={`m${meaningId}`}
            keyHint={LETTERS[index] ?? ""}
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

export function MatchGame({
  again,
  boards,
  finish,
  mode,
}: {
  mode: PracticeMode;
  boards: MatchBoard[];
  again: () => void;
  finish: (results: RoundResult[], durationMs: number) => void;
}) {
  const [state, dispatch] = useReducer(
    (current: BoardsState, action: Parameters<typeof boardsReducer>[1]) =>
      boardsReducer(current, action),
    boards,
    (initial) => newBoards(initial, Date.now())
  );
  const pick = useCallback(
    (side: MatchSide, id: number) =>
      dispatch({ at: Date.now(), id, side, type: "pick" }),
    []
  );

  // A finished board stays up for a beat, then the next one deals.
  const boardDone = state.game.finishedAt !== null && state.finishedAt === null;
  useEffect(() => {
    if (!boardDone) {
      return;
    }
    const id = setTimeout(
      () => dispatch({ at: Date.now(), type: "next-board" }),
      BOARD_BEAT_MS
    );
    return () => clearTimeout(id);
  }, [boardDone]);

  const finished = state.finishedAt !== null;
  // Once per round: the results are final when it finishes.
  const onFinished = useEffectEvent(() =>
    finish(state.results, (state.finishedAt ?? 0) - state.startedAt)
  );
  useEffect(() => {
    if (finished) {
      onFinished();
    }
  }, [finished]);

  // Keys: 1–5 pick a word, A–E a meaning, by row.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const row = Number(event.key) - 1;
      if (row >= 0 && row < state.game.wordOrder.length) {
        const id = state.game.wordOrder[row];
        if (id !== undefined) {
          pick("word", id);
        }
        return;
      }
      const letter = LETTERS.indexOf(event.key.toLowerCase());
      const id = letter === -1 ? undefined : state.game.meaningOrder[letter];
      if (id !== undefined) {
        pick("meaning", id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pick, state.game.meaningOrder, state.game.wordOrder]);

  const total = boardsTotal(state);
  const done =
    state.results.length +
    (state.game.finishedAt === null ? state.game.matched.length : 0);
  const heading = state.boards[state.board]?.heading;

  if (finished) {
    const right = state.results.filter((result) => result.correct).length;
    return (
      <PracticeFrame
        corner={<Timer state={state} />}
        done={total}
        total={total}
      >
        <Finished
          again={again}
          line={`${right} of ${total} right first time, in ${clock((state.finishedAt ?? 0) - state.startedAt)}.`}
          recap={boardsMisses(state).map((pair) => ({
            en: pair.gloss,
            key: String(pair.wordId),
            ru: pair.lemma,
            slug: pair.slug,
          }))}
          title="All matched."
        />
      </PracticeFrame>
    );
  }
  return (
    <PracticeFrame corner={<Timer state={state} />} done={done} total={total}>
      <ModeHeading mode={mode} />
      {heading ? (
        <p className="-mt-3 flex items-baseline gap-2">
          <span className="text-muted-foreground text-[15px]">Root</span>
          <span className="font-headword text-stress text-2xl">{heading}</span>
        </p>
      ) : null}
      <p className="text-muted-foreground -mt-3 text-sm">
        Board {state.board + 1} of {state.boards.length}
      </p>
      <Board pick={pick} state={state.game} />
    </PracticeFrame>
  );
}
