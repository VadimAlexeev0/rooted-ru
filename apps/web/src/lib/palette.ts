// Colour palettes (design system §5), matching the native app. The mode
// (light, dark, system) stays with next-themes; the palette is a second
// attribute on <html>, so theme.css can combine the two.

export type Palette = "forest" | "fjord" | "heather" | "graphite";

export const PALETTES: readonly {
  value: Palette;
  label: string;
  /** Ground, surface and primary, for the swatch in settings. */
  swatch: { light: readonly string[]; dark: readonly string[] };
}[] = [
  {
    label: "Forest",
    swatch: {
      dark: ["#121613", "#1a1f1b", "#7cc7a0"],
      light: ["#f2f4ef", "#ffffff", "#1f5a42"],
    },
    value: "forest",
  },
  {
    label: "Fjord",
    swatch: {
      dark: ["#0f141a", "#171e26", "#8dbbe8"],
      light: ["#eef2f5", "#ffffff", "#1f4f7a"],
    },
    value: "fjord",
  },
  {
    label: "Heather",
    swatch: {
      dark: ["#161115", "#201920", "#dda9d0"],
      light: ["#f4f0f3", "#ffffff", "#6a2d5e"],
    },
    value: "heather",
  },
  {
    label: "Graphite",
    swatch: {
      dark: ["#0f0f0f", "#191919", "#ededea"],
      light: ["#f3f3f1", "#ffffff", "#1a1a19"],
    },
    value: "graphite",
  },
];

export const PALETTE_KEY = "rootedrussian.palette";

const isPalette = (value: unknown): value is Palette =>
  PALETTES.some((palette) => palette.value === value);

/** Runs before first paint (see __root), so a saved palette never flashes. */
export const PALETTE_SCRIPT = `try{var p=localStorage.getItem("${PALETTE_KEY}");if(p&&p!=="forest")document.documentElement.dataset.palette=p}catch(e){}`;

export function currentPalette(): Palette {
  try {
    const saved = localStorage.getItem(PALETTE_KEY);
    return isPalette(saved) ? saved : "forest";
  } catch {
    return "forest";
  }
}

export function setPalette(palette: Palette) {
  const root = document.documentElement;
  if (palette === "forest") {
    delete root.dataset.palette;
  } else {
    root.dataset.palette = palette;
  }
  try {
    localStorage.setItem(PALETTE_KEY, palette);
  } catch {
    // Private mode: the palette lasts for this visit.
  }
}
