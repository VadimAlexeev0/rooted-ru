import { cn } from "heroui-native";
import { Check, X } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../ui/icon";

/**
 * The four meanings for a Check. After an answer the right one is outlined
 * green and a wrong pick struck through, with icons as well as colour.
 */
export function ChoiceList({
  correctOption,
  disabled,
  onPick,
  options,
  picked,
}: {
  options: { gloss: string | null }[];
  onPick: (index: number) => void;
  picked: number | null;
  correctOption: number | null;
  disabled: boolean;
}) {
  const answered = picked !== null && correctOption !== null;
  return (
    <View className="gap-2">
      {options.map((option, index) => {
        const isRight = answered && index === correctOption;
        const isWrongPick =
          answered && index === picked && index !== correctOption;
        // The others step back but stay readable (AA contrast).
        const faded = answered && !isRight && !isWrongPick;
        let state = "";
        if (isRight) {
          state = ", correct";
        } else if (isWrongPick) {
          state = ", your pick";
        }
        return (
          <Pressable
            accessibilityLabel={`${option.gloss ?? "No meaning"}${state}`}
            accessibilityRole="button"
            accessibilityState={{ disabled: disabled || answered }}
            className={cn(
              "bg-card min-h-[54px] flex-row items-center gap-3 rounded-[16px] border-2 border-transparent px-4 py-3 active:scale-[0.99]",
              isRight && "border-primary bg-primary/8",
              isWrongPick && "border-forgot bg-forgot/8",
              faded && "bg-card/60"
            )}
            disabled={disabled || answered}
            key={index}
            onPress={() => onPick(index)}
          >
            <Text
              className={cn(
                "text-foreground font-sans-medium flex-1 text-base",
                isWrongPick && "text-muted-foreground line-through",
                faded && "text-muted-foreground"
              )}
              numberOfLines={2}
            >
              {option.gloss ?? "—"}
            </Text>
            {isRight ? (
              <Icon
                colorClassName="accent-primary"
                icon={Check}
                size={20}
                strokeWidth={2.25}
              />
            ) : null}
            {isWrongPick ? (
              <Icon
                colorClassName="accent-forgot"
                icon={X}
                size={20}
                strokeWidth={2.25}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
