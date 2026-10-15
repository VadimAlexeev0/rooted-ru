import { useToast } from "heroui-native";
import { Volume2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { haptic } from "@/lib/haptics";
import { canSpeakRussian, say, stopSpeaking } from "@/lib/speech";

import { Icon } from "./ui/icon";

/**
 * Speaking state for a word: `speak(rate)` plays it (or stops it if it is
 * already playing), and explains once when the phone has no Russian voice.
 */
export function useSpeak(text: string) {
  const [speaking, setSpeaking] = useState(false);
  const { toast } = useToast();

  // Leaving the screen stops the voice mid-word.
  useEffect(
    () => () => {
      stopSpeaking();
    },
    []
  );

  const speak = async (rate?: number) => {
    haptic.select();
    if (speaking) {
      await stopSpeaking();
      setSpeaking(false);
      return;
    }
    // An English voice reading Cyrillic is worse than silence.
    if (!(await canSpeakRussian())) {
      toast.show({
        description:
          "Add Russian in your phone’s text-to-speech settings to hear words.",
        label: "No Russian voice on this phone",
      });
      return;
    }
    await say(text, {
      onDone: () => setSpeaking(false),
      onStart: () => setSpeaking(true),
      rate,
    });
  };

  return { speak, speaking };
}

/**
 * Plays a word aloud: a bare speaker glyph that sits in the card's corner,
 * no chrome around it. It breathes while the voice is speaking, and a
 * second tap stops it.
 */
export function SpeakButton({
  className,
  size = 40,
  text,
}: {
  text: string;
  size?: number;
  className?: string;
}) {
  const { speak, speaking } = useSpeak(text);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (speaking) {
      pulse.set(
        withRepeat(
          withSequence(
            withTiming(1.08, { duration: 340 }),
            withTiming(1, { duration: 340 })
          ),
          -1
        )
      );
    } else {
      cancelAnimation(pulse);
      pulse.set(withTiming(1, { duration: 160 }));
    }
  }, [pulse, speaking]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  return (
    <Animated.View className={className} style={style}>
      <Pressable
        accessibilityLabel={speaking ? "Stop" : "Play pronunciation"}
        accessibilityRole="button"
        className="items-center justify-center rounded-full active:opacity-50"
        hitSlop={8}
        onPress={() => speak()}
        style={{ height: size, width: size }}
      >
        <Icon
          colorClassName="accent-primary"
          icon={Volume2}
          size={Math.round(size * 0.6)}
          strokeWidth={1.75}
        />
      </Pressable>
    </Animated.View>
  );
}
