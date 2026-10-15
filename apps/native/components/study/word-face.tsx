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
        className="font-headword text-center text-[44px] leading-[52px]"
        text={word.lemma}
      />
      <Text className="text-muted-foreground font-sans text-sm">
        {word.translit}
      </Text>
      <WordLabels aspect={word.aspect} gender={word.gender} pos={word.pos} />
    </View>
  );
}

/** Meaning, one example and the root link, shown on Intro and after Show. */
export function WordMeaning({ word }: { word: CardWord }) {
  return (
    <Animated.View
      className="items-center gap-4"
      entering={FadeInDown.duration(150)}
    >
      <View className="items-center gap-1">
        {word.senses.map((sense, index) => (
          <Text
            className={
              index === 0
                ? "text-foreground text-center font-sans text-lg"
                : "text-muted-foreground text-center font-sans text-base"
            }
            key={index}
          >
            {sense}
          </Text>
        ))}
      </View>
      {word.example ? (
        <View className="bg-default w-full gap-1 rounded-lg px-4 py-3">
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
