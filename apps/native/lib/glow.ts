import { useCSSVariable, useUniwind } from "uniwind";

import { isDarkTheme } from "./appearance";

const FALLBACK = "#1f5a42";

const rgba = (hex: string, alpha: number) => {
  const value = hex.replace("#", "");
  const full =
    value.length === 3
      ? [...value].map((digit) => digit + digit).join("")
      : value;
  const channel = (at: number) => Number.parseInt(full.slice(at, at + 2), 16);
  return `rgba(${channel(0)},${channel(2)},${channel(4)},${alpha})`;
};

/**
 * The glow under a primary disc (play, hold to commit), in the palette's
 * own accent. Dark themes light the disc instead, so there is none.
 */
export function useAccentGlow(): string | undefined {
  const { theme } = useUniwind();
  const [accent] = useCSSVariable(["--accent"]);
  if (isDarkTheme(theme)) {
    return undefined;
  }
  const hex =
    typeof accent === "string" && accent.startsWith("#") ? accent : FALLBACK;
  return `0 10px 28px ${rgba(hex, 0.28)}`;
}
