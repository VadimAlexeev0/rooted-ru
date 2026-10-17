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
import * as Haptics from "expo-haptics";
import { cn, PressableFeedback } from "heroui-native";
import { useEffect, useReducer, useState, useEffectEvent } from "react";
import { Text, View } from "react-native";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { Stressed } from "@/components/stressed";

import { Finished, ModeHeading, PracticeFrame } from "./practice-shell";

// Match and Root families (docs/practice-modes.md): boards of words and
// meanings, tap one of each to pair them, several boards a round.

/** How long a finished board stays up before the next one. */
const BOARD_BEAT_MS = 650;

type Tone = "idle" | "selected" | "wrong" | "matched";

const TILE: Record<Tone, string> = {
  idle: "bg-card border-transparent",
  matched: "bg-primary/8 border-transparent",
  selected: "bg-primary/12 border-primary",
  wrong: "bg-forgot/10 border-forgot",
};

/** One tile. It shakes when it was part of the latest wrong pair. */
function Tile({
  children,
  label,
  onPress,
  shake,
  tone,
}: {
  children: React.ReactNode;
  label: string;
  onPress: () => void;
  /** Changes on every wrong pair this tile is part of. */
  shake: number;
  tone: Tone;
}) {
  const offset = useSharedValue(0);
  useEffect(() => {
    if (shake > 0) {
      offset.set(
        withSequence(
          withTiming(-7, { duration: 50 }),
          withTiming(7, { duration: 70 }),
          withTiming(-4, { duration: 60 }),
          withTiming(0, { duration: 50 })
        )
      );
    }
  }, [offset, shake]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));
  const matched = tone === "matched";
  return (
    <Animated.View className="flex-1" style={style}>
      <PressableFeedback
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{
          disabled: matched,
          selected: tone === "selected",
        }}
        className={cn(
          "min-h-[88px] flex-1 justify-center rounded-[18px] border-2 px-3.5 py-2.5",
          TILE[tone],
          matched && "opacity-40"
        )}
        isDisabled={matched}
        onPress={onPress}
      >
        {children}
      </PressableFeedback>
    </Animated.View>
  );
}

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
  return (
    <Text
      accessibilityLabel="Time"
      className="text-muted-foreground font-sans-medium text-[15px] tabular-nums"
    >
      {clock((state.finishedAt ?? now) - state.startedAt)}
    </Text>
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
    <Animated.View className="gap-3" entering={FadeIn.duration(240)}>
      {state.wordOrder.map((wordId, index) => {
        const word = byId.get(wordId);
        const meaningId = state.meaningOrder[index] ?? wordId;
        const meaning = byId.get(meaningId);
        if (!word || !meaning) {
          return null;
        }
        return (
          <View className="flex-row gap-3" key={wordId}>
            <Tile
              label={word.lemma}
              onPress={() => pick("word", wordId)}
              shake={
                state.wrong?.wordId === wordId ? (state.misses[wordId] ?? 0) : 0
              }
              tone={toneOf(state, "word", wordId)}
            >
              <Stressed
                adjustsFontSizeToFit
                className="font-headword text-[22px] leading-[33px]"
                numberOfLines={1}
                text={word.lemma}
              />
            </Tile>
            <Tile
              label={meaning.gloss}
              onPress={() => pick("meaning", meaningId)}
              shake={
                state.wrong?.meaningId === meaningId
                  ? (state.misses[meaningId] ?? 0)
                  : 0
              }
              tone={toneOf(state, "meaning", meaningId)}
            >
              <Text
                className="text-foreground font-sans text-[15px] leading-[20px]"
                numberOfLines={3}
              >
                {meaning.gloss}
              </Text>
            </Tile>
          </View>
        );
      })}
    </Animated.View>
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

  const pick = (side: MatchSide, id: number) => {
    const action = { at: Date.now(), id, side, type: "pick" } as const;
    const next = boardsReducer(state, action);
    dispatch(action);
    if (next.game.wrong && next.game.wrong !== state.game.wrong) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } else if (next.game.matched.length > state.game.matched.length) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      void Haptics.selectionAsync();
    }
  };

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
      <View className="-mt-2 flex-row items-baseline gap-2">
        {heading ? (
          <>
            <Text className="text-muted-foreground font-sans text-[15px]">
              Root
            </Text>
            <Text className="font-headword text-stress text-[22px] leading-[30px]">
              {heading}
            </Text>
            <Text className="text-muted-foreground font-sans text-[15px]">
              ·
            </Text>
          </>
        ) : null}
        <Text className="text-muted-foreground font-sans text-sm">
          Board {state.board + 1} of {state.boards.length}
        </Text>
      </View>
      <Board key={state.board} pick={pick} state={state.game} />
    </PracticeFrame>
  );
}
