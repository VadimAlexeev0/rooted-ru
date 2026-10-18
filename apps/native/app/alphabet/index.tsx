import { ALPHABET } from "@rooted-ru/content";
import { router, useLocalSearchParams } from "expo-router";
import { Ear } from "lucide-react-native";
import { Text, View } from "react-native";

import { SpeakButton } from "@/components/speak-button";
import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Screen } from "@/components/ui/screen";
import { startRound } from "@/lib/round";

/** The alphabet primer (product spec §7.1.1): 33 letters in six lessons. */
export default function Alphabet() {
  const { first } = useLocalSearchParams<{ first?: string }>();
  return (
    <Screen back className="gap-9" title="The alphabet">
      <Text className="text-muted-foreground -mt-2 font-sans text-[17px] leading-[24px]">
        Thirty-three letters, in the order that makes them easiest: the ones you
        know, the ones that trick you, then the new ones.
      </Text>
      {ALPHABET.map((lesson, index) => (
        <View className="gap-4" key={lesson.title}>
          <View className="gap-1">
            <Text
              accessibilityRole="header"
              className="font-sans-semibold text-foreground text-[20px] leading-[26px]"
            >
              {index + 1}. {lesson.title}
            </Text>
            <Text className="text-muted-foreground font-sans text-[15px] leading-[21px]">
              {lesson.note}
            </Text>
          </View>
          <View className="flex-row flex-wrap justify-between gap-y-2.5">
            {lesson.letters.map((letter) => (
              <View
                className="bg-card w-[48.5%] gap-1 rounded-[16px] p-4 pb-3"
                key={letter.lower}
              >
                <View className="flex-row items-start justify-between">
                  <Text className="font-headword text-foreground text-[32px] leading-[45px]">
                    {letter.upper} {letter.lower}
                  </Text>
                  <SpeakButton
                    className="-mt-1 -mr-2"
                    size={34}
                    text={letter.example.ru}
                  />
                </View>
                <Text className="text-muted-foreground font-sans text-sm">
                  {letter.sound}
                </Text>
                <Text className="font-sans text-sm">
                  <Stressed
                    className="font-headword text-[17px] leading-[25px]"
                    text={letter.example.ru}
                  />
                  <Text className="text-muted-foreground">
                    {" "}
                    {letter.example.en}
                  </Text>
                </Text>
              </View>
            ))}
          </View>
          <Text className="text-foreground bg-foreground/5 rounded-[14px] px-4 py-3 font-sans text-[15px] leading-[24px]">
            <Text className="text-muted-foreground">Now read: </Text>
            {lesson.words.map((word, i) => (
              <Text key={word.ru}>
                {i > 0 ? ", " : ""}
                <Stressed
                  className="font-headword text-base leading-[24px]"
                  text={word.ru}
                />
                <Text className="text-muted-foreground"> ({word.en})</Text>
              </Text>
            ))}
          </Text>
          <BigButton
            icon={Ear}
            label="Practise these letters"
            onPress={() =>
              router.push({
                params: {
                  lesson: String(index + 1),
                  ...(first ? { first } : {}),
                },
                pathname: "/alphabet/[lesson]",
              })
            }
            variant="secondary"
          />
        </View>
      ))}
      {first ? (
        <BigButton
          label="Start my first round"
          onPress={() => startRound({ replace: true })}
        />
      ) : null}
    </Screen>
  );
}
