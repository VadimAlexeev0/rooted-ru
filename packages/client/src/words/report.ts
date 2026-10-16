// "Report a problem" on word detail (spec §7.5): the reasons a learner can
// pick, in the order shown, with the label web, native and admin all use.

export const REPORT_REASONS = [
  { label: "The meaning is wrong", short: "Meaning", value: "meaning" },
  { label: "The stress is wrong", short: "Stress", value: "stress" },
  { label: "A form is wrong", short: "Forms", value: "forms" },
  { label: "An example is wrong", short: "Example", value: "example" },
  { label: "The audio sounds wrong", short: "Audio", value: "audio" },
  { label: "Something else", short: "Other", value: "other" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export const reasonLabel = (value: string) =>
  REPORT_REASONS.find((reason) => reason.value === value)?.short ?? value;
