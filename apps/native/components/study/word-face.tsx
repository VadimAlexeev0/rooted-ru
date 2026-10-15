import type { CardWord } from "@rooted-ru/client/api";
import { Link } from "expo-router";
import { Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { Stressed } from "../stressed";
import { WordLabels } from "../word-labels";

/** The headword in the display serif, the hero of every card. */
export function Headword({ word }: { word: CardWord }) {
  return (
    <View className="items-center gap-2">
      <Stressed
        adjustsFontSizeToFit
        className="font-headword text-center text-[52px] leading-[78px]"
        numberOfLines={2}
        text={word.lemma}
      />
      <Text className="text-muted-foreground font-sans text-base">
        {word.translit}
      </Text>
      <WordLabels aspect={word.aspect} gender={word.gender} pos={word.pos} />
    </View>
  );
}

/** The main meaning plus two more at most; the word page has the rest. */
const SHORT_GLOSS = 40;

function sensesShown(senses: readonly string[]) {
  return (senses[0]?.length ?? 0) <= SHORT_GLOSS ? 3 : 2;
}

function senseClass(index: number, sense: string) {
  if (index > 0) {
    return "text-muted-foreground text-center font-sans text-[15px] leading-[21px]";
  }
  return sense.length <= SHORT_GLOSS
    ? "text-foreground text-center font-sans-medium text-[24px] leading-[30px]"
    : "text-foreground text-center font-sans text-[18px] leading-[26px]";
}

/** Meaning, one example and the root link, shown on Intro and after Show. */
export function WordMeaning({ word }: { word: CardWord }) {
  return (
    <Animated.View
      className="items-center gap-5"
      entering={FadeInDown.duration(200)}
    >
      <View className="items-center gap-2">
        {word.senses.slice(0, sensesShown(word.senses)).map((sense, index) => (
          <Text
            className={senseClass(index, sense)}
            key={index}
            numberOfLines={index === 0 ? undefined : 2}
          >
            {sense}
          </Text>
        ))}
      </View>
      {word.example ? (
        <View className="bg-card border-border w-full gap-1.5 rounded-[16px] border px-5 py-4">
          <Stressed
            className="font-headword-regular text-center text-[17px] leading-[26px]"
            text={word.example.ru}
          />
          <Text className="text-muted-foreground text-center font-sans text-[13px] leading-[18px]">
            {word.example.en}
          </Text>
        </View>
      ) : null}
      {word.knownRelative ? (
        <Link
          href={{
            params: { slug: word.knownRelative.slug },
            pathname: "/words/[slug]",
          }}
        >
          <Text className="text-center font-sans text-sm">
            <Text className="text-stress font-sans-medium">Same root as </Text>
            <Stressed
              className="font-headword underline"
              text={word.knownRelative.lemma}
            />
            {word.knownRelative.gloss ? (
              <Text className="text-muted-foreground font-sans">
                {" "}
                ({word.knownRelative.gloss})
              </Text>
            ) : null}
            <Text className="text-muted-foreground font-sans">
              , which you know.
            </Text>
          </Text>
        </Link>
      ) : null}
    </Animated.View>
  );
}
