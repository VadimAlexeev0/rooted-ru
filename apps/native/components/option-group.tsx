import { cn } from "heroui-native";
import { Pressable, Text, View } from "react-native";

export interface Option<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/**
 * A radio group: tappable rows for onboarding, or a compact segmented row
 * for settings. Screen readers hear each option as a radio button.
 */
export function OptionGroup<T extends string>({
  layout = "rows",
  legend,
  onChange,
  options,
  value,
}: {
  legend: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  layout?: "rows" | "segmented";
}) {
  const rows = layout === "rows";
  return (
    <View
      accessibilityLabel={legend}
      accessibilityRole="radiogroup"
      className="gap-2"
    >
      {rows ? null : (
        <Text className="text-foreground font-sans-medium text-sm">
          {legend}
        </Text>
      )}
      <View
        className={cn(
          rows ? "gap-2" : "bg-default flex-row self-start rounded-[10px] p-1"
        )}
      >
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              className={cn(
                "active:opacity-70",
                rows
                  ? "bg-card border-border min-h-16 flex-row items-center gap-3 rounded-[16px] border-2 px-4 py-3"
                  : "rounded-[7px] px-3 py-2",
                rows && checked && "border-primary bg-primary/8",
                !rows && checked && "bg-card"
              )}
              key={option.value}
              onPress={() => onChange(option.value)}
            >
              <View className={cn(rows && "flex-1 gap-0.5")}>
                <Text
                  className={cn(
                    rows
                      ? "text-foreground font-sans-medium text-[17px]"
                      : "font-sans text-sm",
                    !rows &&
                      (checked ? "text-foreground" : "text-muted-foreground")
                  )}
                >
                  {option.label}
                </Text>
                {rows && option.hint ? (
                  <Text className="text-muted-foreground font-sans text-sm">
                    {option.hint}
                  </Text>
                ) : null}
              </View>
              {rows ? (
                <View
                  className={cn(
                    "size-6 items-center justify-center rounded-full border-2",
                    checked ? "border-primary" : "border-border"
                  )}
                >
                  {checked ? (
                    <View className="bg-primary size-3 rounded-full" />
                  ) : null}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
