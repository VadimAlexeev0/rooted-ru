import { cn } from "heroui-native";
import { View } from "react-native";

import type { Stage } from "./stage-dot";
import { STAGE_LABELS } from "./stage-dot";

const LEVEL: Record<Stage, number> = {
  growing: 2,
  learning: 1,
  new: 0,
  rooted: 4,
  solid: 3,
};

const FILL: Record<Stage, string> = {
  growing: "bg-stage-growing",
  learning: "bg-stage-learning",
  new: "bg-border",
  rooted: "bg-stage-rooted",
  solid: "bg-stage-solid",
};

const HEIGHTS = [0.36, 0.57, 0.79, 1] as const;

/**
 * Memory strength as one to four rising bars (the deck redesign): Learning
 * fills one, Rooted all four. Readable without colour; the label goes to
 * screen readers.
 */
export function StageGlyph({
  size = 14,
  stage,
}: {
  stage: Stage;
  size?: number;
}) {
  const level = LEVEL[stage];
  const bar = Math.max(2, Math.round(size * 0.21));
  return (
    <View
      accessibilityLabel={STAGE_LABELS[stage]}
      accessibilityRole="image"
      className="flex-row items-end"
      style={{ gap: Math.max(1.5, size * 0.14), height: size }}
    >
      {HEIGHTS.map((height, index) => (
        <View
          className={cn(
            "rounded-[1px]",
            index < level ? FILL[stage] : "bg-foreground/12"
          )}
          key={height}
          style={{ height: size * height, width: bar }}
        />
      ))}
    </View>
  );
}
