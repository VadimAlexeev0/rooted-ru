// The study settings that open their own list of choices (deck redesign:
// iOS-style rows with a value, a chevron, then a page of options). Shared
// by the Settings list, which shows the current value, and the option page.

export interface StudyProfile {
  sessionLength: "short" | "standard" | "long";
  dailyGoal: number;
  targetRecall: number;
}

export interface Choice {
  value: string;
  label: string;
  detail?: string;
}

export interface StudyOption {
  title: string;
  footer: string;
  choices: readonly Choice[];
  read: (profile: StudyProfile) => string;
  write: (value: string) => Partial<StudyProfile>;
}

export const STUDY_OPTIONS = {
  "daily-goal": {
    choices: [
      { detail: "About 3 to 5 minutes", label: "1 round", value: "1" },
      { detail: "About 8 minutes", label: "2 rounds", value: "2" },
      { detail: "About 12 minutes", label: "3 rounds", value: "3" },
    ],
    footer: "Your streak and pledge count a day once its goal is met.",
    read: (profile) => String(profile.dailyGoal),
    title: "Daily goal",
    write: (value) => ({ dailyGoal: Number(value) }),
  },
  "round-length": {
    choices: [
      { detail: "A quick top-up", label: "10 words", value: "short" },
      { detail: "The usual round", label: "20 words", value: "standard" },
      { detail: "For a long sitting", label: "40 words", value: "long" },
    ],
    footer:
      "A round never runs longer than this. Due reviews come first, then new words.",
    read: (profile) => profile.sessionLength,
    title: "Round length",
    write: (value) => ({
      sessionLength: value as StudyProfile["sessionLength"],
    }),
  },
  "target-recall": {
    choices: [
      { detail: "Fewest reviews", label: "80%", value: "0.8" },
      { label: "85%", value: "0.85" },
      { detail: "Recommended", label: "90%", value: "0.9" },
      { detail: "Most reviews", label: "95%", value: "0.95" },
    ],
    footer:
      "How sure you want to be of remembering a word when it comes back. Higher means more reviews and fewer forgotten words.",
    read: (profile) => String(profile.targetRecall),
    title: "Target recall",
    write: (value) => ({ targetRecall: Number(value) }),
  },
} as const satisfies Record<string, StudyOption>;

export type StudyOptionKey = keyof typeof STUDY_OPTIONS;

export const isStudyOption = (key: string): key is StudyOptionKey =>
  key in STUDY_OPTIONS;

/** The label of the current choice, for the Settings row's value. */
export function currentLabel(key: StudyOptionKey, profile: StudyProfile) {
  const option: StudyOption = STUDY_OPTIONS[key];
  const value = option.read(profile);
  return option.choices.find((choice) => choice.value === value)?.label ?? "";
}

/** Query keys shared by the Settings list and its sub-pages. */
export const REMINDER_KEY = ["settings", "reminder"] as const;
export const SESSIONS_KEY = ["auth", "sessions"] as const;
