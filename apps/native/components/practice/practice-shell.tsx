import { MODE_COPY } from "@rooted-ru/client/practice/modes";
import type { PracticeMode } from "@rooted-ru/client/practice/modes";
import type { RoundLoad } from "@rooted-ru/client/practice/use-practice-round";
import { router } from "expo-router";
import { PressableFeedback, Spinner } from "heroui-native";
import { Check, LayoutGrid, Shuffle, X } from "lucide-react-native";
import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";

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
  const insets = useSafeAreaInsets();
  const share = total > 0 ? done / total : 0;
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
          accessibilityLabel={`${done} of ${total}`}
          className="bg-foreground/8 h-1.5 flex-1 overflow-hidden rounded-full"
        >
          <View
            className="bg-primary h-full rounded-full"
            style={{ width: `${share * 100}%` }}
          />
        </View>
        <View className="min-w-[52px] items-end pr-2">
          {typeof corner === "string" ? (
            <Text className="text-muted-foreground font-sans-medium text-[15px] tabular-nums">
              {corner}
            </Text>
          ) : (
            corner
          )}
        </View>
      </View>
      <View className="flex-1 gap-5 px-5 pt-4">{children}</View>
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
      <View className="flex-1 items-center justify-center">
        <Spinner />
      </View>
    );
  }
  if (load === "empty") {
    return (
      <Notice
        actionLabel="Other games"
        body={`${MODE_COPY[mode].needs} Each round is built from words you’ve studied.`}
        onAction={() => router.back()}
        title="Not enough words yet"
      />
    );
  }
  if (load === "locked") {
    return (
      <Notice
        actionLabel="See Premium"
        body="Practice games come with Rooted Premium. Your reviews and new words stay free."
        onAction={() =>
          router.replace({ params: { from: "practice" }, pathname: "/premium" })
        }
        title="Practice is part of Premium"
      />
    );
  }
  if (load === "error") {
    return (
      <Notice
        actionLabel="Try again"
        body="Check your connection and try again."
        onAction={again}
        title="Couldn’t deal a round"
      />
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
    <View className="flex-1 gap-6">
      <ScrollView
        contentContainerClassName="flex-grow justify-center gap-8 py-4"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          className="items-center gap-3"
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
          <Text className="font-headword-semibold text-foreground text-center text-[36px] leading-[50px]">
            {title}
          </Text>
          <Text className="text-muted-foreground text-center font-sans text-[17px] leading-[24px]">
            {line}
          </Text>
          <Text className="text-muted-foreground text-center font-sans text-[13px] leading-[18px]">
            Practice doesn’t change when words come back.
          </Text>
        </Animated.View>
        {recap.length > 0 ? (
          <View className="gap-2">
            <Text className="text-muted-foreground font-sans-semibold px-1 text-[13px]">
              Worth another look
            </Text>
            <View className="bg-card overflow-hidden rounded-2xl">
              {recap.map((item, index) => (
                <PressableFeedback
                  accessibilityRole="link"
                  className={
                    index > 0
                      ? "border-border/80 flex-row items-baseline gap-3 border-t px-4 py-3"
                      : "flex-row items-baseline gap-3 px-4 py-3"
                  }
                  key={item.key}
                  onPress={() =>
                    router.push({
                      params: { slug: item.slug },
                      pathname: "/words/[slug]",
                    })
                  }
                >
                  <Stressed
                    className="font-headword text-foreground text-lg"
                    text={item.ru}
                  />
                  {item.en ? (
                    <Text
                      className="text-muted-foreground flex-1 font-sans text-[15px]"
                      numberOfLines={1}
                    >
                      {item.en}
                    </Text>
                  ) : null}
                </PressableFeedback>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
      <View className="gap-3">
        <BigButton icon={Shuffle} label="Play again" onPress={again} />
        <BigButton
          icon={LayoutGrid}
          label="Other games"
          onPress={() => router.back()}
          variant="secondary"
        />
      </View>
    </View>
  );
}

/** A mode's title and instruction above the board or question. */
export function ModeHeading({ mode }: { mode: PracticeMode }) {
  return (
    <View className="gap-1">
      <Text
        accessibilityRole="header"
        className="font-headword text-foreground text-[28px] leading-[42px]"
      >
        {MODE_COPY[mode].title}
      </Text>
      <Text className="text-muted-foreground font-sans text-base">
        {MODE_COPY[mode].ask}
      </Text>
    </View>
  );
}
