import type { EngineConfig } from "./config";
import type { WordState } from "./fsrs";

/** Learner-facing stage (product spec §5.1). Derived for display, never stored. */
export type Stage = "new" | "learning" | "growing" | "solid" | "rooted";

export const stages: readonly Stage[] = [
  "new",
  "learning",
  "growing",
  "solid",
  "rooted",
];

export const deriveStage = (
  state: WordState | null,
  config: EngineConfig
): Stage => {
  if (!state) {
    return "new";
  }
  if (state.phase !== "review") {
    return "learning";
  }
  if (state.stability < config.stages.solidFromDays) {
    return "growing";
  }
  if (state.stability > config.stages.rootedAboveDays) {
    return "rooted";
  }
  return "solid";
};
