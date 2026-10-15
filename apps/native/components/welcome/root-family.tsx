import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { Line, Path } from "react-native-svg";
import { useCSSVariable } from "uniwind";

import { Stressed } from "../stressed";

// The signature of Welcome (apps/web/DESIGN.md), phone layout: the root ход
// just under the ground line, one taproot down the middle and a short branch
// out to each word of its family. The SVG keeps the figure's exact aspect, so
// the words (real text, placed in percent) sit on the ends of their lines.

const FAMILY = [
  { gloss: "exit", lemma: "вы́ход" },
  { gloss: "entrance", lemma: "вход" },
  { gloss: "to walk", lemma: "ходи́ть" },
  { gloss: "crossing", lemma: "перехо́д" },
  { gloss: "to arrive", lemma: "приходи́ть" },
  { gloss: "to leave", lemma: "уходи́ть" },
  { gloss: "hike", lemma: "похо́д" },
];

const WIDTH = 390;
const HEIGHT = 520;
const ROOT: [number, number] = [195, 62];
const ENDS: [number, number][] = [
  [96, 120],
  [294, 172],
  [96, 224],
  [294, 276],
  [96, 328],
  [294, 380],
  [96, 432],
];

const branch = ([x, y]: [number, number]) =>
  `M${ROOT[0]} ${ROOT[1]} L${ROOT[0]} ${y - 34} C${ROOT[0]} ${y - 12}, ${x} ${y - 30}, ${x} ${y}`;

export function RootFamily() {
  const primary = String(useCSSVariable("--accent"));
  return (
    <View
      accessibilityLabel="Words that grow from the root ход: выход, exit; вход, entrance; ходить, to walk; переход, crossing; приходить, to arrive; уходить, to leave; поход, hike."
      accessible
      className="w-full"
      style={{ aspectRatio: WIDTH / HEIGHT }}
    >
      <Svg
        height="100%"
        preserveAspectRatio="none"
        style={{ position: "absolute" }}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
      >
        <Line
          stroke={primary}
          strokeOpacity={0.5}
          strokeWidth={1}
          x1={0}
          x2={WIDTH}
          y1={1}
          y2={1}
        />
        {ENDS.map((end) => (
          <Path
            d={branch(end)}
            fill="none"
            key={`${end[0]}-${end[1]}`}
            stroke={primary}
            strokeOpacity={0.35}
            strokeWidth={1.25}
          />
        ))}
      </Svg>
      <Text
        className="font-headword text-stress absolute text-[30px] leading-[45px]"
        style={{
          left: "50%",
          top: `${((ROOT[1] - 44) / HEIGHT) * 100}%`,
          transform: [{ translateX: -24 }],
        }}
      >
        ход
      </Text>
      {FAMILY.map((member, index) => {
        const [x, y] = ENDS[index] ?? [0, 0];
        return (
          <Animated.View
            className="absolute w-32 items-center"
            entering={FadeIn.delay(120 + index * 70).duration(400)}
            key={member.lemma}
            style={{
              left: `${(x / WIDTH) * 100}%`,
              top: `${(y / HEIGHT) * 100 + 0.8}%`,
              transform: [{ translateX: -64 }],
            }}
          >
            <Stressed
              className="font-headword text-xl leading-[30px]"
              text={member.lemma}
            />
            <Text className="text-muted-foreground font-sans text-xs">
              {member.gloss}
            </Text>
          </Animated.View>
        );
      })}
    </View>
  );
}
