import { cn } from "heroui-native";
import { Pressable, Text, View } from "react-native";

const SEGMENT_SHADOW = "0 1px 2px rgba(28, 33, 29, 0.12)";

export interface Segment<T extends string> {
  value: T;
  label: string;
}

/**
 * A full-width segmented control. Screen readers hear a tab list, so the
 * visual legend isn't needed.
 */
export function Segmented<T extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  options: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="tablist"
      className="bg-default flex-row rounded-[12px] p-1"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            className={cn(
              "h-9 flex-1 items-center justify-center rounded-[9px]",
              selected && "bg-segment"
            )}
            key={option.value}
            onPress={() => onChange(option.value)}
            style={selected ? { boxShadow: SEGMENT_SHADOW } : undefined}
          >
            <Text
              className={cn(
                "text-sm",
                selected
                  ? "text-foreground font-sans-semibold"
                  : "text-muted-foreground font-sans-medium"
              )}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
