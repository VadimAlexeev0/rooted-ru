import * as SecureStore from "expo-secure-store";
import { Uniwind } from "uniwind";

export type Appearance = "system" | "light" | "dark";

const KEY = "rootedrussian.appearance";

const isAppearance = (value: string | null): value is Appearance =>
  value === "system" || value === "light" || value === "dark";

/** The saved appearance for this device, "system" if none. */
export async function loadAppearance(): Promise<Appearance> {
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    return isAppearance(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

export async function setAppearance(appearance: Appearance) {
  Uniwind.setTheme(appearance);
  try {
    await SecureStore.setItemAsync(KEY, appearance);
  } catch {
    // Not saved; it still applies until the app restarts.
  }
}

/** Applies the saved appearance at launch. */
export async function restoreAppearance() {
  Uniwind.setTheme(await loadAppearance());
}
