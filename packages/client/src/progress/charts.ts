// Geometry and wording for the Progress screen (product spec §7.7), shared
// by web (SVG) and native (react-native-svg) so both draw the same picture.

export interface Box {
  width: number;
  height: number;
}

/** An SVG path through the values, scaled to the box (0 at the bottom). */
export function linePath(values: readonly number[], box: Box): string {
  if (values.length === 0) {
    return "";
  }
  const top = Math.max(1, ...values);
  const step = values.length > 1 ? box.width / (values.length - 1) : 0;
  return values
    .map((value, index) => {
      const x = index * step;
      const y = box.height - (value / top) * box.height;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

/** The same line closed down to the baseline, for a soft fill under it. */
export function areaPath(values: readonly number[], box: Box): string {
  const line = linePath(values, box);
  return line ? `${line} L${box.width} ${box.height} L0 ${box.height} Z` : "";
}

/**
 * The Today sparkline's points: from the learner's first day with any
 * recall. Empty until there are three such days, since a line through one
 * or two points says nothing yet.
 */
export function sparkValues(values: readonly number[]): number[] {
  const first = values.findIndex((value) => value > 0);
  if (first === -1 || values.length - first < 3) {
    return [];
  }
  return values.slice(first);
}

/**
 * The recall history from the learner's first studied day, but never fewer
 * than `minDays` points, so a new learner's chart isn't 90 days of zeros.
 */
export function recentHistory<T extends { recall: number }>(
  history: readonly T[],
  minDays = 14
): T[] {
  const first = history.findIndex((point) => point.recall > 0);
  if (first === -1) {
    return history.slice(-minDays);
  }
  return history.slice(Math.min(first, Math.max(history.length - minDays, 0)));
}

/** Days with any recall: below a few, a line says nothing yet. */
export const studiedDays = (history: readonly { recall: number }[]) =>
  history.filter((point) => point.recall > 0).length;

/** 0 for no sessions, then 1–3 by how many were finished that day. */
export const heatLevel = (sessions: number): 0 | 1 | 2 | 3 =>
  Math.min(3, Math.max(0, sessions)) as 0 | 1 | 2 | 3;

/** Splits a run of days (oldest first) into weeks of seven. */
export function weeks<T>(days: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    out.push(days.slice(i, i + 7));
  }
  return out;
}

const ROUND_TO = [
  [10_000, 1000],
  [1000, 250],
  [200, 50],
  [0, 10],
] as const;

/** "1,500": a frontier rank rounded to what the estimate can honestly say. */
export function roughRank(rank: number): string {
  const [, step] = ROUND_TO.find(([from]) => rank >= from) ?? [0, 10];
  const rounded = Math.max(step, Math.round(rank / step) * step);
  return rounded.toLocaleString("en-GB");
}

export type StudiedStage = "learning" | "growing" | "solid" | "rooted";

export const STUDIED_STAGES: readonly StudiedStage[] = [
  "learning",
  "growing",
  "solid",
  "rooted",
];

/** Each stage's share of studied words, for the one horizontal bar. */
export function stageShares(
  stages: Record<StudiedStage, number>
): { stage: StudiedStage; count: number; share: number }[] {
  const total = STUDIED_STAGES.reduce((sum, stage) => sum + stages[stage], 0);
  return STUDIED_STAGES.map((stage) => ({
    count: stages[stage],
    share: total > 0 ? stages[stage] / total : 0,
    stage,
  }));
}
