import type { CardWord } from "@rooted-ru/client/api";
import { PressableFeedback } from "heroui-native";
import { Volume2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useSpeak } from "@/components/speak-button";
import { Icon } from "@/components/ui/icon";
import { useAccentGlow } from "@/lib/glow";
import { canSpeakRussian } from "@/lib/speech";

import { Headword } from "./word-face";

/**
 * The face of a Listen card (spec §4.2): a big play button, and the word
 * only once it's answered. Without a Russian voice it shows the word.
 */
export function ListenFace({
  answered,
  word,
}: {
  word: CardWord;
  answered: boolean;
}) {
  const glow = useAccentGlow();
  const { speak, speaking } = useSpeak(word.lemma, word.audio);
  const [voice, setVoice] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const check = async () => {
      // A recorded clip needs no device voice.
      const ok = word.audio !== null || (await canSpeakRussian());
      if (live) {
        setVoice(ok);
      }
    };
    void check();
    return () => {
      live = false;
    };
  }, [word.audio]);
  if (answered || voice === false) {
    return (
      <View className="flex-1 justify-center gap-4">
        <Headword word={word} />
        {voice === false && !answered ? (
          <Text className="text-muted-foreground text-center font-sans text-[14px]">
            No Russian voice on this phone, so read it instead.
          </Text>
        ) : null}
      </View>
    );
  }
  return (
    <View className="flex-1 items-center justify-center gap-4">
      <PressableFeedback
        accessibilityLabel={speaking ? "Playing" : "Play the word"}
        accessibilityRole="button"
        className="bg-primary size-28 items-center justify-center rounded-full"
        onPress={() => speak()}
        style={{ boxShadow: glow }}
      >
        <Icon
          colorClassName="accent-primary-foreground"
          icon={Volume2}
          size={44}
          strokeWidth={1.75}
        />
      </PressableFeedback>
      <Pressable
        accessibilityRole="button"
        className="px-3 py-2"
        hitSlop={8}
        onPress={() => speak(0.45)}
      >
        <Text className="text-muted-foreground font-sans-medium text-[15px]">
          Slower
        </Text>
      </Pressable>
    </View>
  );
}
