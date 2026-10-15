import { cn } from "@rooted-ru/ui/lib/utils";
import { Check } from "lucide-react";
import { useTheme } from "next-themes";

import { PALETTES } from "@/lib/palette";
import type { Palette } from "@/lib/palette";

/** Four tiles previewing each palette's ground, surface and colour. */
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
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Palette</legend>
      <div className="grid max-w-md grid-cols-4 gap-3">
        {PALETTES.map((palette) => {
          const [ground, surface, primary] = palette.swatch[mode];
          const selected = palette.value === value;
          return (
            <label
              className={cn(
                "has-focus-visible:ring-ring relative grid cursor-pointer gap-2 rounded-2xl border-2 p-1.5 has-focus-visible:ring-2",
                selected ? "border-primary" : "border-transparent"
              )}
              key={palette.value}
            >
              <input
                checked={selected}
                className="sr-only"
                name="palette"
                onChange={() => onChange(palette.value)}
                type="radio"
                value={palette.value}
              />
              <span
                aria-hidden
                className="grid aspect-[3/4] content-end gap-1.5 rounded-xl border p-2"
                style={{ background: ground }}
              >
                <span
                  className="h-3 rounded-md"
                  style={{ background: surface }}
                />
                <span
                  className="h-5 rounded-md"
                  style={{ background: primary }}
                />
              </span>
              <span className="text-center text-sm font-medium">
                {palette.label}
              </span>
              {selected ? (
                <span className="bg-primary text-primary-foreground absolute top-3 right-3 grid size-5 place-items-center rounded-full">
                  <Check aria-hidden className="size-3" strokeWidth={3} />
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
