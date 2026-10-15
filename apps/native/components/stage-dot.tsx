import { cn } from "heroui-native";
import { Text, View } from "react-native";

export type Stage = "new" | "learning" | "growing" | "solid" | "rooted";

export const STAGE_LABELS: Record<Stage, string> = {
  growing: "Growing",
  learning: "Learning",
  new: "New",
  rooted: "Rooted",
  solid: "Solid",
};

const STAGE_COLOURS: Record<Stage, string> = {
  growing: "bg-stage-growing",
  learning: "bg-stage-learning",
  new: "border border-muted-foreground/50",
  rooted: "bg-stage-rooted",
  solid: "bg-stage-solid",
};

/** A stage dot, always with its label: colour never carries meaning alone. */
export function StageDot({ stage }: { stage: Stage }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={cn("size-2.5 rounded-full", STAGE_COLOURS[stage])} />
      <Text className="text-foreground font-sans text-sm">
        {STAGE_LABELS[stage]}
      </Text>
    </View>
  );
}
