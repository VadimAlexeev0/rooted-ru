// The study settings and their choices (deck redesign). Native shows each
// as a row that opens a page of options; web as a row with a select. Both
// show the current choice's label as the row's value.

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
      { detail: "About 5 minutes", label: "1 round", value: "1" },
      { detail: "About 10 minutes", label: "2 rounds", value: "2" },
      { detail: "About 15 minutes", label: "3 rounds", value: "3" },
    ],
    footer:
      "Minutes are for 20-card rounds. Any finished round keeps your streak going, and one missed day is forgiven once a week.",
    read: (profile) => String(profile.dailyGoal),
    title: "Daily goal",
    write: (value) => ({ dailyGoal: Number(value) }),
  },
  "round-length": {
    choices: [
      { detail: "A quick top-up", label: "10 cards", value: "short" },
      { detail: "The usual round", label: "20 cards", value: "standard" },
      { detail: "For a long sitting", label: "40 cards", value: "long" },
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
