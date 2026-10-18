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
import { canSpeakRussian, playClip, say, stopSpeaking } from "@/lib/speech";

import { Icon } from "./ui/icon";

/**
 * Speaking state for a word: `speak(rate)` plays it (or stops it if it is
 * already playing). A recorded clip (`audio`, plan M9) plays when there is
 * one; otherwise the phone's voice reads `text`, with a note once when it
 * has no Russian voice.
 */
export function useSpeak(text: string, audio?: string | null) {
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
    const events = {
      onDone: () => setSpeaking(false),
      onStart: () => setSpeaking(true),
      rate,
    };
    if (audio && (await playClip(audio, events))) {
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
    await say(text, events);
  };

  return { speak, speaking };
}

/** A long press's rate: clips play at 0.7, the phone's voice at 0.55. */
const SLOW = 0.55;

/**
 * Plays a word aloud: a bare speaker glyph that sits in the card's corner,
 * no chrome around it. It breathes while the voice is speaking, and a
 * second tap stops it. A long press plays it slowly.
 */
export function SpeakButton({
  audio,
  className,
  size = 40,
  text,
}: {
  text: string;
  /** A recorded clip's key, played instead of the phone's voice. */
  audio?: string | null;
  size?: number;
  className?: string;
}) {
  const { speak, speaking } = useSpeak(text, audio);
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
        accessibilityActions={[{ label: "Play slowly", name: "slow" }]}
        accessibilityHint="Long press to hear it slowly"
        accessibilityLabel={speaking ? "Stop" : "Play pronunciation"}
        accessibilityRole="button"
        className="items-center justify-center rounded-full active:opacity-50"
        hitSlop={8}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "slow") {
            void speak(SLOW);
          }
        }}
        onLongPress={() => speak(SLOW)}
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
