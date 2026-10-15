import { cn, PressableFeedback } from "heroui-native";
import { Check } from "lucide-react-native";
import { Text, View } from "react-native";
import { useUniwind } from "uniwind";

import { isDarkTheme, PALETTES } from "@/lib/appearance";
import type { Palette } from "@/lib/appearance";

/**
 * Palette tiles: each is a small picture of the app in that palette (the
 * ground, a card, a primary button), in the current light or dark mode.
 */
export function PalettePicker({
  onChange,
  value,
}: {
  value: Palette;
  onChange: (palette: Palette) => void;
}) {
  const { theme } = useUniwind();
  const mode = isDarkTheme(theme) ? "dark" : "light";
  return (
    <View
      accessibilityLabel="Palette"
      accessibilityRole="radiogroup"
      className="flex-row gap-2.5"
    >
      {PALETTES.map((palette) => {
        const [ground, surface, primary] = palette.swatch[mode];
        const selected = palette.value === value;
        return (
          <PressableFeedback
            accessibilityLabel={palette.label}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            className="flex-1 items-center gap-2"
            key={palette.value}
            onPress={() => onChange(palette.value)}
          >
            <View
              className={cn(
                "aspect-[3/4] w-full overflow-hidden rounded-[14px] border-2 p-1.5",
                selected ? "border-primary" : "border-border"
              )}
              style={{ backgroundColor: ground }}
            >
              <View
                className="flex-1 justify-end gap-1 rounded-[8px] p-1.5"
                style={{ backgroundColor: surface }}
              >
                <View
                  className="h-1.5 w-3/4 rounded-full opacity-25"
                  style={{ backgroundColor: primary }}
                />
                <View
                  className="h-2.5 rounded-[4px]"
                  style={{ backgroundColor: primary }}
                />
              </View>
              {selected ? (
                <View
                  className="absolute top-1 right-1 size-5 items-center justify-center rounded-full"
                  style={{ backgroundColor: primary }}
                >
                  <Check color={ground} size={12} strokeWidth={3} />
                </View>
              ) : null}
            </View>
            <Text
              className={cn(
                "text-[13px]",
                selected
                  ? "text-foreground font-sans-semibold"
                  : "text-muted-foreground font-sans-medium"
              )}
            >
              {palette.label}
            </Text>
          </PressableFeedback>
        );
      })}
    </View>
  );
}
