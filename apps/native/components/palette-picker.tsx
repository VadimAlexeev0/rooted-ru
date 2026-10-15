import { Pressable, View } from "react-native";
import { useUniwind } from "uniwind";

import { isDarkTheme, PALETTES } from "@/lib/appearance";
import type { Palette } from "@/lib/appearance";
import { haptic } from "@/lib/haptics";

/**
 * Palette swatches for a Settings row: one dot per palette in its primary
 * colour, the chosen one ringed.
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
        const [, surface, primary] = palette.swatch[mode];
        const selected = palette.value === value;
        return (
          <Pressable
            accessibilityLabel={palette.label}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            className="size-[34px] items-center justify-center rounded-full active:opacity-70"
            hitSlop={4}
            key={palette.value}
            onPress={() => {
              haptic.select();
              onChange(palette.value);
            }}
            style={
              selected
                ? { borderColor: primary, borderWidth: 2 }
                : { borderColor: "transparent", borderWidth: 2 }
            }
          >
            <View
              className="size-[26px] rounded-full"
              style={{
                backgroundColor: primary,
                borderColor: surface,
                borderWidth: selected ? 2 : 0,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
