import { cn } from "heroui-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { useScreenReader } from "@/lib/screen-reader";

import { Stressed } from "../stressed";

// The signature of Welcome (docs/web-design.md), phone layout on one screen.
// A word of the ход family stands above the ground line and its root sits
// below it. Every couple of seconds the prefix and ending change around a
// root that never moves, so the page shows a whole family in one frame.

interface Member {
  ending: string;
  gloss: string;
  prefix: string;
  root: string;
}

const FAMILY: Member[] = [
  { ending: "", gloss: "exit", prefix: "вы́", root: "ход" },
  { ending: "", gloss: "entrance", prefix: "в", root: "ход" },
  { ending: "", gloss: "crossing", prefix: "пере", root: "хо́д" },
  { ending: "и́ть", gloss: "to walk", prefix: "", root: "ход" },
  { ending: "и́ть", gloss: "to arrive", prefix: "при", root: "ход" },
  { ending: "", gloss: "hike", prefix: "по", root: "хо́д" },
  { ending: "и́ть", gloss: "to leave", prefix: "у", root: "ход" },
];

const LABEL = `Words that grow from the root ход: ${FAMILY.map(
  (member) =>
    `${(member.prefix + member.root + member.ending).replaceAll("́", "")}, ${member.gloss}`
).join("; ")}.`;

const WORD = "font-headword-regular text-foreground";
const FAMILY_WORD = "font-headword-regular text-[17px] leading-[28px]";
const HOLD_MS = 2200;
const OUT_MS = 180;
const IN_MS = 360;
const SHIFT = 8;
const ease = Easing.out(Easing.cubic);

// Literata's Cyrillic runs about 0.6 em a letter. The widest side of any word
// here is пере, which has to fit beside half the root, so the word gets a
// seventh of the row.
const sizeFor = (width: number) =>
  Math.round(Math.min(64, Math.max(40, (width - 40) / 7)));

export function RootWord() {
  const { height, width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const screenReader = useScreenReader();
  const [rootWidth, setRootWidth] = useState(0);
  // 1 while a word is shown, 0 while its affixes are away.
  const shown = useSharedValue(0);
  const grow = useSharedValue(0);

  useEffect(() => {
    grow.set(withTiming(1, { duration: 700, easing: ease }));
  }, [grow]);

  useEffect(() => {
    shown.set(
      withDelay(
        index === 0 ? 420 : 0,
        withTiming(1, { duration: IN_MS, easing: ease })
      )
    );
  }, [index, shown]);

  // Shows the word at `to`, or the next one, once the affixes are away.
  const show = useCallback((to: number | null) => {
    setIndex((current) => to ?? (current + 1) % FAMILY.length);
  }, []);
  const turn = useCallback(
    (to: number | null) => {
      shown.set(
        withTiming(0, { duration: OUT_MS }, (finished) => {
          if (finished) {
            runOnJS(show)(to);
          }
        })
      );
    },
    [show, shown]
  );

  // Changing words would be a distraction read aloud, and motion the
  // learner asked to avoid. A tap also stops it: the learner has taken over.
  const [paused, setPaused] = useState(false);
  const auto = !(reduceMotion || screenReader || paused);
  useEffect(() => {
    if (!auto) {
      return;
    }
    const timer = setInterval(() => turn(null), HOLD_MS);
    return () => clearInterval(timer);
  }, [auto, turn]);

  const pick = (to: number | null) => {
    setPaused(true);
    if (to !== index) {
      turn(to);
    }
  };

  const prefixStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: (1 - shown.value) * -SHIFT }],
  }));
  const endingStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: (1 - shown.value) * SHIFT }],
  }));
  const glossStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const rootStyle = useAnimatedStyle(() => ({
    opacity: grow.value,
    transform: [{ translateY: (1 - grow.value) * -6 }],
  }));
  const taprootStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: grow.value }],
  }));

  const member = FAMILY[index] ?? FAMILY[0];
  const size = sizeFor(width);
  const wordSize = { fontSize: size, lineHeight: Math.round(size * 1.25) };
  // A small phone keeps the family and drops its caption.
  const short = height < 700;
  // A taller phone has room for a deeper root.
  const taproot = Math.round(Math.min(110, Math.max(32, (height - 620) / 2.6)));

  return (
    <Pressable
      accessibilityLabel={LABEL}
      accessible
      className="flex-1 justify-center py-4"
      onPress={() => pick(null)}
    >
      <Animated.Text
        className="text-muted-foreground mb-1 text-center font-sans text-base"
        style={glossStyle}
      >
        {member?.gloss}
      </Animated.Text>
      <View className="flex-row items-end">
        <Animated.View className="flex-1 items-end" style={prefixStyle}>
          <Stressed
            className={WORD}
            numberOfLines={1}
            style={wordSize}
            text={member?.prefix ?? ""}
          />
        </Animated.View>
        <View
          onLayout={(event) => setRootWidth(event.nativeEvent.layout.width)}
        >
          <Stressed
            className={WORD}
            style={wordSize}
            text={member?.root ?? "ход"}
          />
        </View>
        <Animated.View className="flex-1 items-start" style={endingStyle}>
          <Stressed
            className={WORD}
            numberOfLines={1}
            style={wordSize}
            text={member?.ending ?? ""}
          />
        </Animated.View>
      </View>
      {/* The ground line, drawn heavier under the root's letters. */}
      <View className="-mx-5 mt-2 flex-row items-center">
        <View className="bg-primary/50 h-px flex-1" />
        <View
          className="bg-primary h-[3px] rounded-full"
          style={{ width: rootWidth }}
        />
        <View className="bg-primary/50 h-px flex-1" />
      </View>
      <Animated.View
        className="bg-primary/50 w-px self-center"
        style={[{ height: taproot, transformOrigin: "top" }, taprootStyle]}
      />
      <Animated.View className="items-center gap-1 pt-1" style={rootStyle}>
        <Text className="font-headword text-stress text-[28px] leading-[36px]">
          ход
        </Text>
        {short ? null : (
          <Text className="text-muted-foreground font-sans text-[13px]">
            One root, seven words
          </Text>
        )}
        {/* The whole family, the word above picked out. Tap one to see it. */}
        <View className="flex-row flex-wrap justify-center gap-x-3.5 px-2 pt-2">
          {FAMILY.map((each, at) => {
            const text = each.prefix + each.root + each.ending;
            return (
              <Pressable
                className={cn(
                  "border-b-2",
                  at === index ? "border-primary" : "border-transparent"
                )}
                hitSlop={6}
                key={text}
                onPress={() => pick(at)}
              >
                {at === index ? (
                  <Stressed className={FAMILY_WORD} text={text} />
                ) : (
                  <Text className={cn(FAMILY_WORD, "text-muted-foreground")}>
                    {text}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
    </Pressable>
  );
}
