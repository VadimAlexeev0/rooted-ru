import * as Haptics from "expo-haptics";

// One vocabulary of haptics across the app (design system §6): a light tap
// for answers and choices, a selection tick for pickers and progress, and a
// success notification only where a moment deserves it.

/** Fires a haptic without waiting; devices without one just stay still. */
async function feel(run: () => Promise<void>) {
  try {
    await run();
  } catch {
    // No haptics engine (emulators, some Androids).
  }
}

export const haptic = {
  /** Firmer, for the end of a hold. */
  firm: () =>
    feel(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** Picking an option, flipping a toggle, moving a hold ring. */
  select: () => feel(() => Haptics.selectionAsync()),
  success: () =>
    feel(() =>
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    ),
  /** An answer or a press that commits something. */
  tap: () => feel(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  warning: () =>
    feel(() =>
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    ),
};
