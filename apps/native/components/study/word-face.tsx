import type { CardWord } from "@rooted-ru/client/api";
import { Link } from "expo-router";
import { Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";

import { SpeakButton } from "../speak-button";
import { Stressed } from "../stressed";
import { labelText } from "../word-labels";

/** The headword in the display serif, the hero of every card. */
export function Headword({ word }: { word: CardWord }) {
  return (
    <View className="items-center gap-1.5">
      <Stressed
        adjustsFontSizeToFit
        className="font-headword text-center text-[52px] leading-[73px]"
        numberOfLines={2}
        text={word.lemma}
      />
      <Text className="text-muted-foreground text-center font-sans text-[15px]">
        {word.translit} · {labelText(word)}
      </Text>
    </View>
  );
}

/** The main meaning plus two more at most; the word page has the rest. */
const SHORT_GLOSS = 40;

function sensesShown(senses: readonly string[]) {
  return (senses[0]?.length ?? 0) <= SHORT_GLOSS ? 3 : 2;
}

/**
 * Meaning, one example and the root link, under the card's divider. Shown
 * on a new word straight away, and on a review once it's turned over.
 */
export function WordMeaning({ word }: { word: CardWord }) {
  const [first, ...rest] = word.senses.slice(0, sensesShown(word.senses));
  return (
    <Animated.View className="gap-3.5" entering={FadeInDown.duration(220)}>
      <View className="gap-1">
        {/* The emoji sits with the meaning, never the headword: on a review
            it would give the answer away before the card is turned. */}
        {first ? (
          <Text
            className={
              first.length <= SHORT_GLOSS
                ? "text-foreground font-sans-semibold text-[24px] leading-[30px]"
                : "text-foreground font-sans-medium text-[19px] leading-[26px]"
            }
          >
            {word.emoji ? `${word.emoji}  ` : null}
            {first}
          </Text>
        ) : null}
        {rest.length > 0 ? (
          <Text
            className="text-muted-foreground font-sans text-[15px] leading-[21px]"
            numberOfLines={2}
          >
            {rest.join("; ")}
          </Text>
        ) : null}
      </View>
      {word.example ? (
        <View className="bg-foreground/5 gap-[3px] rounded-[16px] px-4 py-3.5">
          <View className="flex-row items-start justify-between gap-2">
            <Stressed
              className="font-headword-regular flex-1 text-[18px] leading-[26px]"
              text={word.example.ru}
            />
            {/* Only recorded sentences: a phone voice reading a whole
                sentence is too rough to learn from. */}
            {word.example.audio ? (
              <SpeakButton
                audio={word.example.audio}
                className="-my-1 -mr-2"
                size={32}
                text={word.example.ru}
              />
            ) : null}
          </View>
          <Text className="text-muted-foreground font-sans text-[15px] leading-[20px]">
            {word.example.en}
          </Text>
        </View>
      ) : null}
      {word.knownRelative ? (
        <Animated.View entering={FadeIn.delay(160)}>
          <Link
            href={{
              params: { slug: word.knownRelative.slug },
              pathname: "/words/[slug]",
            }}
          >
            <Text className="text-muted-foreground font-sans text-[14px] leading-[22px]">
              Same root as{" "}
              <Stressed
                className="font-headword text-foreground text-[16px]"
                text={word.knownRelative.lemma}
              />
              {word.knownRelative.gloss ? ` (${word.knownRelative.gloss})` : ""}
              , which you know
            </Text>
          </Link>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
