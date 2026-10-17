import {
  clock,
  firstTry,
  matchReducer,
  practiceProps,
} from "@rooted-ru/client/practice/match";
import type { MatchSide, MatchState } from "@rooted-ru/client/practice/match";
import { useMatchRound } from "@rooted-ru/client/practice/use-match-round";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { cn, PressableFeedback, Spinner } from "heroui-native";
import { Check, Shuffle, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { analytics } from "@/lib/analytics";
import { client } from "@/utils/orpc";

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
  const end = state.finishedAt ?? now;
  return (
    <Text
      accessibilityLabel="Time"
      className="text-muted-foreground font-sans-medium text-[15px] tabular-nums"
    >
      {clock(end - state.startedAt)}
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

function Finished({ again, state }: { state: MatchState; again: () => void }) {
  const right = firstTry(state);
  const total = state.words.length;
  const time = clock((state.finishedAt ?? state.startedAt) - state.startedAt);
  return (
    <View className="flex-1 justify-between gap-8">
      <Animated.View
        className="flex-1 items-center justify-center gap-4"
        entering={ZoomIn.duration(320)}
      >
        <View className="bg-primary/12 size-16 items-center justify-center rounded-full">
          <Icon
            colorClassName="accent-primary"
            icon={Check}
            size={30}
            strokeWidth={2}
          />
        </View>
        <Text className="font-headword-semibold text-foreground text-center text-[40px] leading-[56px]">
          All matched.
        </Text>
        <Text className="text-muted-foreground text-center font-sans text-[17px] leading-[24px]">
          {right} of {total} right first time, in {time}.
        </Text>
        <Text className="text-muted-foreground max-w-[300px] text-center font-sans text-[13px] leading-[18px]">
          Practice is just for fun. It doesn’t change when words come back.
        </Text>
      </Animated.View>
      <View className="gap-3">
        <BigButton icon={Shuffle} label="Play again" onPress={again} />
        <BigButton
          label="Done"
          onPress={() => router.back()}
          variant="secondary"
        />
      </View>
    </View>
  );
}

function Notice({
  actionLabel,
  body,
  onAction,
  title,
}: {
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <View className="flex-1 justify-between">
      <View className="flex-1 items-center justify-center gap-2 px-4">
        <Text className="font-headword text-foreground text-center text-[28px] leading-[42px]">
          {title}
        </Text>
        <Text className="text-muted-foreground text-center font-sans text-base">
          {body}
        </Text>
      </View>
      <BigButton label={actionLabel} onPress={onAction} />
    </View>
  );
}

/** Match (product spec §7.10): pair words with meanings, logged as practice. */
export function MatchGame() {
  const insets = useSafeAreaInsets();
  const { again, game, load, pick } = useMatchRound({
    client,
    onFinished: (finished) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      analytics.track("practice_round_finished", practiceProps(finished));
    },
  });

  const onPick = (side: MatchSide, id: number) => {
    const next = matchReducer(game, { at: Date.now(), id, side, type: "pick" });
    pick(side, id);
    if (next.wrong) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } else if (next.matched.length > game.matched.length) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      void Haptics.selectionAsync();
    }
  };

  const total = game.words.length;
  const done = game.matched.length;

  return (
    <View
      className="bg-background flex-1"
      style={{ paddingBottom: insets.bottom + 12, paddingTop: insets.top + 4 }}
    >
      <View className="h-12 flex-row items-center gap-3 px-3">
        <IconButton
          icon={X}
          label="Close"
          onPress={() => router.back()}
          size={16}
        />
        <View
          accessibilityLabel={`${done} of ${total} matched`}
          className="flex-1 flex-row gap-1.5"
        >
          {game.words.map((w, index) => (
            <View
              className={cn(
                "h-1.5 flex-1 rounded-full",
                index < done ? "bg-primary" : "bg-foreground/8"
              )}
              key={w.id}
            />
          ))}
        </View>
        <View className="min-w-[52px] items-end pr-2">
          {load === "ready" ? <Timer state={game} /> : null}
        </View>
      </View>

      <View className="flex-1 gap-5 px-5 pt-4">
        {load === "loading" ? (
          <View className="flex-1 items-center justify-center">
            <Spinner />
          </View>
        ) : null}
        {load === "empty" ? (
          <Notice
            actionLabel="Back to Today"
            onAction={() => router.back()}
            body="Match uses words you’ve studied. A round or two of study and it’s ready."
            title="Study a few words first"
          />
        ) : null}
        {load === "locked" ? (
          <Notice
            actionLabel="See Premium"
            onAction={() =>
              router.replace({
                params: { from: "practice" },
                pathname: "/premium",
              })
            }
            body="Match and the other practice games come with Rooted Premium. Your reviews and new words stay free."
            title="Practice is part of Premium"
          />
        ) : null}
        {load === "error" ? (
          <Notice
            actionLabel="Try again"
            onAction={again}
            body="Check your connection and try again."
            title="Couldn’t deal a round"
          />
        ) : null}
        {load === "ready" && game.finishedAt === null ? (
          <>
            <View className="gap-1">
              <Text
                accessibilityRole="header"
                className="font-headword text-foreground text-[32px] leading-[48px]"
              >
                Match
              </Text>
              <Text className="text-muted-foreground font-sans text-base">
                Tap a word, then its meaning.
              </Text>
            </View>
            <Board pick={onPick} state={game} />
          </>
        ) : null}
        {load === "ready" && game.finishedAt !== null ? (
          <Finished again={again} state={game} />
        ) : null}
      </View>
    </View>
  );
}
