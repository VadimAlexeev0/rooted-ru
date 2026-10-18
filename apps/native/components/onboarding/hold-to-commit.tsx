import { cn } from "heroui-native";
import { Check } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  createAnimatedComponent,
  Easing,
  cancelAnimation,
  interpolate,
  ReduceMotion,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { Icon } from "@/components/ui/icon";
import { useAccentGlow } from "@/lib/glow";
import { haptic } from "@/lib/haptics";

const SIZE = 200;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2 - 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const DISC = SIZE - 56;
/** One ring segment per day of the pledge. */
const DAYS = 7;
const SEGMENT = CIRCUMFERENCE / DAYS;
/** Room between segments, including the round caps. */
const GAP = STROKE + 7;
const ARC = SEGMENT - GAP;
const HOLD_MS = 2100;
const SEEDS = Array.from({ length: DAYS }, (_, day) => day);

const AnimatedCircle = createAnimatedComponent(Circle);

/** How full a day's segment is, 0 to 1. */
const fillOf = (progress: number, day: number) => {
  "worklet";
  return Math.min(Math.max(progress * DAYS - day, 0), 1);
};

/** The angle (radians, clockwise from 12 o'clock) at a segment's middle. */
const angleOf = (day: number) =>
  ((day + 0.5) / DAYS) * 2 * Math.PI - Math.PI / 2;

function DaySegment({
  color,
  day,
  progress,
}: {
  color: string;
  day: number;
  progress: SharedValue<number>;
}) {
  const props = useAnimatedProps(() => {
    const fill = fillOf(progress.value, day);
    return {
      strokeDashoffset: ARC * (1 - fill),
      // A round cap on a zero-length dash still draws a dot.
      strokeOpacity: fill > 0.01 ? 1 : 0,
    };
  });
  return (
    <AnimatedCircle
      animatedProps={props}
      cx={SIZE / 2}
      cy={SIZE / 2}
      fill="none"
      origin={`${SIZE / 2}, ${SIZE / 2}`}
      r={RADIUS}
      rotation={-90 + (day * 360) / DAYS + ((GAP / 2) * 360) / CIRCUMFERENCE}
      stroke={color}
      strokeDasharray={`${ARC} ${CIRCUMFERENCE}`}
      strokeLinecap="round"
      strokeWidth={STROKE}
    />
  );
}

/** A seed thrown off the ring when the pledge is made. */
function Seed({ burst, day }: { burst: SharedValue<number>; day: number }) {
  const angle = angleOf(day);
  const style = useAnimatedStyle(() => {
    const distance = RADIUS + interpolate(burst.value, [0, 1], [0, 46]);
    return {
      opacity: interpolate(burst.value, [0, 0.15, 1], [0, 1, 0]),
      transform: [
        { translateX: Math.cos(angle) * distance },
        { translateY: Math.sin(angle) * distance },
        { scale: interpolate(burst.value, [0, 0.3, 1], [0.5, 1.4, 0.8]) },
      ],
    };
  });
  return (
    <Animated.View
      className={cn(
        "absolute size-3.5 rounded-full",
        day % 2 === 0 ? "bg-primary" : "bg-stress"
      )}
      style={[{ left: SIZE / 2 - 7, top: SIZE / 2 - 7 }, style]}
    />
  );
}

/** Stronger ticks as the week fills: a pledge should feel like it builds. */
const tick = (day: number) => {
  if (day < 3) {
    return haptic.select();
  }
  if (day < 6) {
    return haptic.tap();
  }
  return haptic.firm();
};

/**
 * Press and hold to commit (onboarding pledge). Seven segments, one per day,
 * fill over two seconds while the centre counts the days and the haptics
 * build; the disc gives under the thumb. Completing it springs the disc
 * back, sends a ripple out and scatters seven seeds. Letting go early drains
 * it. Screen readers get a plain button that commits on activate.
 */
export function HoldToCommit({
  colors,
  label,
  onCommit,
}: {
  label: string;
  /** Ring track and fill, from the palette (SVG can't take classes). */
  colors: { track: string; fill: string };
  onCommit: () => void;
}) {
  const glow = useAccentGlow();
  const progress = useSharedValue(0);
  const press = useSharedValue(1);
  const burst = useSharedValue(0);
  const [day, setDay] = useState(0);
  const [done, setDone] = useState(false);

  const finish = async () => {
    setDone(true);
    setDay(DAYS);
    press.set(
      withSequence(
        withSpring(1.08, { damping: 8, stiffness: 320 }),
        withSpring(1, { damping: 12, stiffness: 200 })
      )
    );
    burst.set(
      withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })
    );
    await haptic.firm();
    await haptic.success();
    onCommit();
  };

  // Each day reached ticks once and moves the count.
  useAnimatedReaction(
    () => Math.floor(progress.value * DAYS + 0.001),
    (reached, previous) => {
      if (previous === null || reached === previous) {
        return;
      }
      runOnJS(setDay)(reached);
      if (reached > previous && reached < DAYS) {
        runOnJS(tick)(reached);
      }
    }
  );

  const disc = useAnimatedStyle(() => ({
    transform: [{ scale: press.value }],
  }));
  // A soft halo that grows with the hold, then rides out as the ripple.
  const halo = useAnimatedStyle(() => ({
    opacity:
      burst.value > 0
        ? interpolate(burst.value, [0, 1], [0.35, 0])
        : interpolate(progress.value, [0, 1], [0, 0.18]),
    transform: [
      {
        scale:
          burst.value > 0
            ? interpolate(burst.value, [0, 1], [1.12, 1.7])
            : interpolate(progress.value, [0, 1], [0.9, 1.12]),
      },
    ],
  }));

  const start = () => {
    if (done) {
      return;
    }
    haptic.select();
    // The disc gives slowly under the thumb, all the way to the seventh day.
    press.set(
      withTiming(0.9, {
        duration: HOLD_MS * (1 - progress.value),
        easing: Easing.out(Easing.quad),
      })
    );
    progress.set(
      withTiming(
        1,
        {
          duration: HOLD_MS * (1 - progress.value),
          easing: Easing.linear,
          // The fill is the hold's timer, not decoration: under reduced
          // motion it still takes the full hold, or any tap would commit.
          reduceMotion: ReduceMotion.Never,
        },
        (finished) => {
          if (finished) {
            runOnJS(finish)();
          }
        }
      )
    );
  };
  const stop = () => {
    if (done || progress.value >= 1) {
      return;
    }
    cancelAnimation(progress);
    press.set(withSpring(1, { damping: 14, stiffness: 220 }));
    progress.set(
      withTiming(0, {
        duration: 420,
        easing: Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.Never,
      })
    );
  };

  let center = (
    <Text className="text-primary-foreground font-sans-semibold text-center text-[17px] leading-[22px]">
      Hold to{"\n"}commit
    </Text>
  );
  if (done) {
    center = (
      <Animated.View entering={ZoomIn.springify().damping(11)}>
        <Icon
          colorClassName="accent-primary-foreground"
          icon={Check}
          size={56}
          strokeWidth={2.5}
        />
      </Animated.View>
    );
  } else if (day > 0) {
    center = (
      <View className="items-center">
        <Animated.Text
          className="text-primary-foreground font-headword-semibold text-[52px] leading-[73px]"
          entering={ZoomIn.duration(160)}
          key={day}
        >
          {day}
        </Animated.Text>
        <Text className="text-primary-foreground/80 font-sans-medium text-[14px]">
          {day === 1 ? "day" : "days"}
        </Text>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityActions={[{ label, name: "activate" }]}
      accessibilityHint="Press and hold"
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: done }}
      className="items-center"
      onAccessibilityAction={async () => {
        if (!done) {
          progress.set(withTiming(1, { duration: 300 }));
          await finish();
        }
      }}
      onPressIn={start}
      onPressOut={stop}
    >
      <View style={{ height: SIZE, width: SIZE }}>
        <Animated.View
          className="bg-primary absolute rounded-full"
          pointerEvents="none"
          style={[
            {
              height: DISC,
              left: (SIZE - DISC) / 2,
              top: (SIZE - DISC) / 2,
              width: DISC,
            },
            halo,
          ]}
        />
        <Svg height={SIZE} style={{ position: "absolute" }} width={SIZE}>
          {SEEDS.map((index) => (
            <Circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              fill="none"
              key={`track-${index}`}
              origin={`${SIZE / 2}, ${SIZE / 2}`}
              r={RADIUS}
              rotation={
                -90 + (index * 360) / DAYS + ((GAP / 2) * 360) / CIRCUMFERENCE
              }
              stroke={colors.track}
              strokeDasharray={`${ARC} ${CIRCUMFERENCE}`}
              strokeLinecap="round"
              strokeWidth={STROKE}
            />
          ))}
          {SEEDS.map((index) => (
            <DaySegment
              color={colors.fill}
              day={index}
              key={`fill-${index}`}
              progress={progress}
            />
          ))}
        </Svg>
        {SEEDS.map((index) => (
          <Seed burst={burst} day={index} key={`seed-${index}`} />
        ))}
        <Animated.View
          className="bg-primary absolute items-center justify-center rounded-full"
          style={[
            {
              boxShadow: glow,
              height: DISC,
              left: (SIZE - DISC) / 2,
              top: (SIZE - DISC) / 2,
              width: DISC,
            },
            disc,
          ]}
        >
          {center}
        </Animated.View>
      </View>
    </Pressable>
  );
}
