// Settings copy for the schedule tuned to the learner's memory (plan step 4),
// shared by web and native.

export interface Tuning {
  on: boolean;
  reviews: number | null;
  fittedAt: Date | null;
}

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});
const COUNT = new Intl.NumberFormat("en-GB");

export const TUNING_LABEL = "Tune to my memory";

export const TUNING_FOOTER =
  "Your schedule learns how fast you forget from your own answers, so words come back just before they’d slip.";

/** The line under the switch: where tuning stands for this learner. */
export function tuningDetail(tuning: Tuning): string {
  if (!(tuning.reviews && tuning.fittedAt)) {
    return "Starts after about 400 reviews, then updates weekly";
  }
  const from = `${COUNT.format(tuning.reviews)} reviews · ${DATE.format(tuning.fittedAt)}`;
  return tuning.on
    ? `Tuned to you from ${from}`
    : `Standard schedule. Tuned version ready from ${from}`;
}
