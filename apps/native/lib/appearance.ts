import * as SecureStore from "expo-secure-store";
import { Appearance as SystemAppearance } from "react-native";
import { Uniwind } from "uniwind";

export type Appearance = "system" | "light" | "dark";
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

const APPEARANCE_KEY = "rootedrussian.appearance";
const PALETTE_KEY = "rootedrussian.palette";

const isAppearance = (value: string | null): value is Appearance =>
  value === "system" || value === "light" || value === "dark";

const isPalette = (value: string | null): value is Palette =>
  PALETTES.some((palette) => palette.value === value);

let current: { appearance: Appearance; palette: Palette } = {
  appearance: "system",
  palette: "forest",
};

type Mode = "light" | "dark";
type ThemeName = Mode | `${Exclude<Palette, "forest">}-${Mode}`;

/** Forest is plain "light"/"dark"; the others are "<palette>-<mode>". */
export function themeName(palette: Palette, mode: Mode): ThemeName {
  return palette === "forest" ? mode : `${palette}-${mode}`;
}

export function isDarkTheme(theme: string) {
  return theme === "dark" || theme.endsWith("-dark");
}

function apply() {
  const mode =
    current.appearance === "system"
      ? (SystemAppearance.getColorScheme() ?? "light")
      : current.appearance;
  Uniwind.setTheme(
    themeName(current.palette, mode === "dark" ? "dark" : "light")
  );
}

async function read(key: string) {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function write(key: string, value: string) {
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Not saved; it still applies until the app restarts.
  }
}

/** The saved appearance and palette for this device. */
export function currentAppearance() {
  return current;
}

export async function setAppearance(appearance: Appearance) {
  current = { ...current, appearance };
  apply();
  await write(APPEARANCE_KEY, appearance);
}

export async function setPalette(palette: Palette) {
  current = { ...current, palette };
  apply();
  await write(PALETTE_KEY, palette);
}

/**
 * Applies the saved appearance and palette at launch, and follows the
 * system's light or dark setting while the appearance is "system".
 */
export async function restoreAppearance() {
  const [appearance, palette] = await Promise.all([
    read(APPEARANCE_KEY),
    read(PALETTE_KEY),
  ]);
  current = {
    appearance: isAppearance(appearance) ? appearance : "system",
    palette: isPalette(palette) ? palette : "forest",
  };
  apply();
  const subscription = SystemAppearance.addChangeListener(() => {
    if (current.appearance === "system") {
      apply();
    }
  });
  return () => subscription.remove();
}
