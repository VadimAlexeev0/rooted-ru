import type { DaySnapshot } from "./invariants";
import type { PersonaResult } from "./run";

// A day-by-day summary of one lifecycle run, as Markdown.

const percent = (value: number | null) =>
  value === null ? "–" : `${Math.round(value * 100)}%`;

function sum(values: number[]): number {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total;
}

const average = (values: number[]) =>
  values.length > 0 ? sum(values) / values.length : 0;

const dash = (value: number) => (value ? String(value) : "–");

function fitLine(run: PersonaResult["run"]): string {
  const fitted = run.fits.filter((f) => f.fit);
  const last = fitted.at(-1)?.fit;
  if (!last) {
    return `- FSRS fits: none kept (${run.fits.length} tried)`;
  }
  return `- FSRS fits: ${fitted.length} of ${run.fits.length} kept, first on day ${fitted[0]?.day}; the last scored ${last.reviews} reviews, predicting ${percent(last.predictedRecall)} recall against ${percent(last.actualRecall)} recalled`;
}

function summary({ days, persona, problems, run }: PersonaResult): string[] {
  const studyDays = days.filter((d) => d.sessions > 0);
  const last = days.at(-1);
  const reviews = run.answers.filter(
    (a) => a.elapsedDays !== null && a.elapsedDays >= 1
  );
  const recalled = reviews.filter((a) => a.recalled).length;
  const count = (test: (s: (typeof run.sessions)[number]) => boolean) =>
    run.sessions.filter(test).length;
  const stages = last?.stages ?? {
    growing: 0,
    learning: 0,
    rooted: 0,
    solid: 0,
  };
  return [
    `- Days: ${days.length}, studied on ${studyDays.length}; rounds: ${run.sessions.length} (${count((s) => s.completed)} finished, ${count((s) => s.abandoned)} left, ${count((s) => s.expired)} closed at midnight); empty starts: ${run.emptyStarts.length}`,
    `- Answers: ${run.answers.length}; new words met: ${sum(run.sessions.map((s) => s.newWords))}; biggest round: ${Math.max(0, ...run.sessions.map((s) => s.cards))} cards`,
    `- Words studied at the end: ${last?.studiedWords ?? 0} (learning ${stages.learning}, growing ${stages.growing}, solid ${stages.solid}, rooted ${stages.rooted})`,
    `- Reviews a day or more apart: ${reviews.length}, recalled ${percent(reviews.length > 0 ? recalled / reviews.length : null)} (target 90%)`,
    `- New words a studied day: ${average(studyDays.slice(0, 30).map((d) => d.newWords)).toFixed(1)} in the first 30, ${average(studyDays.slice(-30).map((d) => d.newWords)).toFixed(1)} in the last 30`,
    `- Level frontier at the end: ${last?.frontier ?? "none"} (the learner really knows about rank ${persona.knownFrontier})`,
    `- Streak at the end: ${last?.streak ?? 0}; longest wait for an overdue word: ${Math.max(0, ...days.map((d) => d.maxOverdueDays)).toFixed(1)} days`,
    fitLine(run),
    `- Problems: ${problems.length}`,
  ];
}

function row(d: DaySnapshot): string {
  const zone = d.timeZone.split("/").at(-1)?.replaceAll("_", " ") ?? d.timeZone;
  const cells = [
    d.day,
    d.date,
    zone,
    d.sessions ? `${d.completed}/${d.sessions}` : "–",
    dash(d.cards),
    dash(d.newWords),
    dash(d.reviews),
    percent(d.reviewRecall),
    dash(d.again),
    d.studiedWords,
    `${d.stages.learning} / ${d.stages.growing} / ${d.stages.solid} / ${d.stages.rooted}`,
    d.overdue ? `${d.overdue} (${d.maxOverdueDays.toFixed(1)}d)` : "–",
    d.dueTomorrow,
    d.streak,
    d.recallToday,
    d.frontier ?? "–",
    d.problems.length || "",
  ];
  return `| ${cells.join(" | ")} |`;
}

export function renderReport(result: PersonaResult): string {
  const { days, persona, problems } = result;
  const lines = [
    `# ${persona.name}`,
    "",
    persona.about,
    "",
    ...summary(result),
    "",
    "| Day | Date | Zone | Rounds | Cards | New | Reviews | Recalled | Again | Studied | L / G / S / R | Overdue (oldest) | Due tmrw | Streak | Recallable | Frontier | ! |",
    "| --: | --- | --- | --: | --: | --: | --: | --: | --: | --: | --- | --- | --: | --: | --: | --: | --: |",
    ...days.map(row),
  ];
  if (problems.length > 0) {
    lines.push(
      "",
      "## Problems",
      "",
      ...problems.slice(0, 100).map((p) => `- ${p}`)
    );
  }
  return `${lines.join("\n")}\n`;
}
