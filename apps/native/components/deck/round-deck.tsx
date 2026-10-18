import { cn } from "heroui-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Stressed } from "@/components/stressed";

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
    <View className={cn(layers && "pb-3.5", className)}>
      {layers ? (
        <>
          <View
            aria-hidden
            className="bg-foreground/6 absolute inset-x-6 bottom-0 h-10 rounded-[24px]"
          />
          <View
            aria-hidden
            className="bg-foreground/4 absolute inset-x-3 bottom-[7px] h-10 rounded-[24px]"
          />
        </>
      ) : null}
      <View
        className="bg-card gap-[18px] rounded-[24px] p-[22px]"
        style={{
          boxShadow:
            "0 1px 2px rgba(28,33,29,0.06), 0 8px 24px rgba(28,33,29,0.07)",
        }}
      >
        {children}
      </View>
    </View>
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
    <View
      accessibilityLabel={`${shown.map((item) => item.lemma.replaceAll("́", "")).join(", ")}${more > 0 ? ` and ${more} more` : ""}`}
      accessible
      className="flex-row flex-wrap items-baseline gap-x-4"
    >
      {shown.map((item, index) => (
        <View key={item.lemma} style={{ opacity: FADE[index] }}>
          <Stressed
            className="font-headword text-[31px] leading-[44px]"
            text={item.lemma}
          />
        </View>
      ))}
      {more > 0 ? (
        <Animated.Text
          className="text-muted-foreground font-sans-medium text-[17px]"
          entering={FadeIn}
        >
          +{more} more
        </Animated.Text>
      ) : null}
    </View>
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
    <View className="flex-row items-baseline justify-between gap-3">
      <Text className="text-foreground font-sans-semibold text-[17px]">
        {title}
      </Text>
      {detail ? (
        <Text className="text-muted-foreground font-sans text-[15px]">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}
