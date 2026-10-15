import { cn } from "heroui-native";
import { Check, X } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { useCSSVariable } from "uniwind";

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
  const [primary, forgot] = useCSSVariable(["--accent", "--danger"]);
  const answered = picked !== null && correctOption !== null;
  return (
    <View className="gap-2">
      {options.map((option, index) => {
        const isRight = answered && index === correctOption;
        const isWrongPick =
          answered && index === picked && index !== correctOption;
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
              "bg-card border-border min-h-[52px] flex-row items-center gap-3 rounded-[14px] border px-4 py-3 active:opacity-70",
              isRight && "border-primary bg-primary/10 border-2",
              isWrongPick && "border-forgot bg-forgot/10",
              answered && !isRight && !isWrongPick && "opacity-60"
            )}
            disabled={disabled || answered}
            key={index}
            onPress={() => onPick(index)}
          >
            <Text
              className={cn(
                "text-foreground font-sans-medium flex-1 text-base",
                isWrongPick && "text-muted-foreground line-through"
              )}
            >
              {option.gloss ?? "—"}
            </Text>
            {isRight ? <Check color={String(primary)} size={20} /> : null}
            {isWrongPick ? <X color={String(forgot)} size={20} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
