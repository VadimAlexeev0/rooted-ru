import { ALPHABET } from "@rooted-ru/content";
import { router, useLocalSearchParams } from "expo-router";
import { Button } from "heroui-native";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { Stressed } from "@/components/stressed";
import { newSessionId } from "@/lib/session-id";

/** The alphabet primer (product spec §7.1.1): 33 letters in six lessons. */
export default function Alphabet() {
  const { first } = useLocalSearchParams<{ first?: string }>();
  return (
    <Container>
      <View className="gap-10 px-4 pt-2 pb-12">
        <Text className="text-muted-foreground font-sans text-base">
          Thirty-three letters, in the order that makes them easiest: the ones
          you know, the ones that trick you, then the new ones.
        </Text>
        {ALPHABET.map((lesson, index) => (
          <View className="gap-4" key={lesson.title}>
            <View className="gap-1">
              <Text
                accessibilityRole="header"
                className="font-sans-semibold text-foreground text-lg"
              >
                {index + 1}. {lesson.title}
              </Text>
              <Text className="text-muted-foreground font-sans text-sm">
                {lesson.note}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-2">
              {lesson.letters.map((letter) => (
                <View
                  className="bg-card border-border w-[48.5%] gap-1 rounded-lg border p-4"
                  key={letter.lower}
                >
                  <Text className="font-headword text-foreground text-[30px] leading-[45px]">
                    {letter.upper} {letter.lower}
                  </Text>
                  <Text className="text-muted-foreground font-sans text-sm">
                    {letter.sound}
                  </Text>
                  <Text className="font-sans text-sm">
                    <Stressed
                      className="font-headword text-base leading-[24px]"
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
            <Text className="text-foreground font-sans text-sm">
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
          </View>
        ))}
        {first ? (
          <Button
            onPress={() =>
              router.replace({
                params: { id: newSessionId() },
                pathname: "/study",
              })
            }
            size="lg"
          >
            <Button.Label>Start my first round</Button.Label>
          </Button>
        ) : null}
      </View>
    </Container>
  );
}
