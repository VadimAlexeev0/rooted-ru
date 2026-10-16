import type { ReactNode } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { haptic } from "@/lib/haptics";

/** How far, as a share of the screen, a swipe must travel to count. */
const COMMIT_SHARE = 0.28;
/** A fast flick counts even when short. */
const FLICK_VELOCITY = 900;

// Built outside the component: React Compiler reads a capitalized call
// inside one as a component. That hides the chain from the Reanimated
// plugin, so the callbacks below say "worklet" themselves.
const panGesture = () => Gesture.Pan();

/**
 * A revealed Recall card can be swiped: right for Remembered, left for
 * Forgot (spec §4.3). Swipes are optional; the buttons do the same. The
 * card leans and shows which answer it's heading for, and a light tick
 * marks the point where letting go would commit.
 */
export function SwipeCard({
  children,
  enabled,
  onSwipe,
}: {
  children: ReactNode;
  enabled: boolean;
  onSwipe: (remembered: boolean) => void;
}) {
  const { width } = useWindowDimensions();
  const commitAt = width * COMMIT_SHARE;
  const x = useSharedValue(0);
  const armed = useSharedValue(0);

  const pan = panGesture()
    .enabled(enabled)
    // Horizontal only, so the card's scroll keeps working.
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate((event) => {
      "worklet";
      x.set(event.translationX);
      const side = Math.abs(event.translationX) >= commitAt ? 1 : 0;
      if (side !== armed.get()) {
        armed.set(side);
        if (side) {
          runOnJS(haptic.select)();
        }
      }
    })
    .onEnd((event) => {
      "worklet";
      const far = Math.abs(event.translationX) >= commitAt;
      const flick =
        Math.abs(event.velocityX) >= FLICK_VELOCITY &&
        Math.sign(event.velocityX) === Math.sign(event.translationX);
      armed.set(0);
      if (far || flick) {
        runOnJS(onSwipe)(event.translationX > 0);
        return;
      }
      x.set(withSpring(0, { damping: 18, stiffness: 220 }));
    });

  const card = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { rotate: `${interpolate(x.get(), [-width, width], [-9, 9])}deg` },
    ],
  }));
  const remembered = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [0, commitAt], [0, 1], "clamp"),
  }));
  const forgot = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [-commitAt, 0], [1, 0], "clamp"),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View className="flex-1" style={card}>
        {children}
        <Animated.View
          className="border-primary bg-primary/6 absolute inset-0 items-start rounded-[30px] border-2 p-6"
          pointerEvents="none"
          style={remembered}
        >
          <View className="bg-primary rounded-full px-3.5 py-1.5">
            <Text className="font-sans-semibold text-primary-foreground text-[15px]">
              Remembered
            </Text>
          </View>
        </Animated.View>
        <Animated.View
          className="border-forgot bg-forgot/6 absolute inset-0 items-end rounded-[30px] border-2 p-6"
          pointerEvents="none"
          style={forgot}
        >
          <View className="bg-forgot rounded-full px-3.5 py-1.5">
            <Text className="font-sans-semibold text-[15px] text-white">
              Forgot
            </Text>
          </View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}
