import { useTheme } from "next-themes";

import { PALETTES } from "@/lib/palette";
import type { Palette } from "@/lib/palette";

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
  const { resolvedTheme } = useTheme();
  const mode = resolvedTheme === "dark" ? "dark" : "light";
  return (
    <fieldset className="flex gap-1.5">
      <legend className="sr-only">Palette</legend>
      {PALETTES.map((palette) => {
        const [, surface, primary] = palette.swatch[mode];
        const selected = palette.value === value;
        return (
          <label
            className="has-focus-visible:ring-ring/60 grid size-[34px] cursor-pointer place-items-center rounded-full border-2 transition-transform active:scale-95 has-focus-visible:ring-2"
            key={palette.value}
            style={{ borderColor: selected ? primary : "transparent" }}
            title={palette.label}
          >
            <input
              checked={selected}
              className="sr-only"
              name="palette"
              onChange={() => onChange(palette.value)}
              type="radio"
              value={palette.value}
            />
            <span className="sr-only">{palette.label}</span>
            <span
              aria-hidden
              className="size-[26px] rounded-full"
              style={{
                background: primary,
                border: selected ? `2px solid ${surface}` : undefined,
              }}
            />
          </label>
        );
      })}
    </fieldset>
  );
}
