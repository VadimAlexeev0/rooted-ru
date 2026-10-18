import type { Persona, SessionPlan } from "./learner";

// The four learner lives the 90-day runs cover. Day 0 is Monday 4 January
// 2027, so the runs cross the spring DST changes in New York (14 March, day
// 69) and London (28 March, day 83).

const START = "2027-01-04";

const minutes = (hour: number, random: () => number, spread = 90) =>
  hour * 60 + Math.floor(random() * spread);

/** One or two rounds most days, sometimes one cut short. */
export const steady: Persona = {
  about:
    "Studies most mornings and some evenings in London, skips about one day in twelve and leaves the odd round half done.",
  days: 90,
  knownFrontier: 300,
  memoryFactor: () => 1,
  name: "steady",
  seed: 7,
  sessions: (_day, random) => {
    if (random() < 0.08) {
      return [];
    }
    const plans: SessionPlan[] = [{ at: minutes(7, random) }];
    if (random() < 0.5) {
      plans.push({ at: minutes(19, random, 120) });
    }
    for (const plan of plans) {
      if (random() < 0.05) {
        plan.abandonAfter = Math.floor(random() * 12);
      }
    }
    return plans;
  },
  start: START,
  timeZone: () => "Europe/London",
};

/** Two good weeks, three weeks away, then back every day. */
export const lapsed: Persona = {
  about:
    "Studies daily in Berlin for two weeks, disappears for three (days 14 to 34), then comes back to a pile of overdue words and studies daily again.",
  days: 90,
  knownFrontier: 300,
  memoryFactor: () => 1,
  name: "lapsed",
  seed: 11,
  sessions: (day, random) =>
    day >= 14 && day < 35
      ? []
      : [
          { at: minutes(8, random) },
          ...(random() < 0.4 ? [{ at: minutes(20, random) }] : []),
        ],
  start: START,
  timeZone: () => "Europe/Berlin",
};

/** Forgets much faster than the scheduler expects. */
export const struggling: Persona = {
  about:
    "Knows little Russian and forgets twice as fast as FSRS assumes (memory factor 0.45), studying once or twice a day in Los Angeles.",
  days: 90,
  knownFrontier: 80,
  memoryFactor: () => 0.45,
  name: "struggling",
  seed: 23,
  sessions: (_day, random) => [
    { at: minutes(18, random) },
    ...(random() < 0.4 ? [{ at: minutes(21, random, 60) }] : []),
  ],
  start: START,
  timeZone: () => "America/Los_Angeles",
};

/** Abandons, double taps, undos, late nights, a trip to Tokyo and DST. */
export const messy: Persona = {
  about:
    "Lives in New York (DST starts on day 69) with a week in Tokyo (days 40 to 46). Starts rounds just before midnight, leaves rounds and comes back to them, double-taps answers and undoes mis-taps.",
  days: 90,
  knownFrontier: 600,
  memoryFactor: () => 0.9,
  messy: { doubleSubmit: 0.05, undo: 0.04 },
  name: "messy",
  seed: 31,
  sessions: (day, random) => {
    if (random() < 0.12) {
      return [];
    }
    const plans: SessionPlan[] = [];
    if (random() < 0.7) {
      plans.push({
        abandonAfter: random() < 0.2 ? Math.floor(random() * 10) : undefined,
        at: minutes(12, random, 180),
      });
    }
    if (random() < 0.4) {
      // The same day, later: a left round is picked up again.
      plans.push({ at: minutes(18, random, 120) });
    }
    if (day % 9 === 4 || random() < 0.12) {
      // Late: the round runs past midnight.
      plans.push({ at: 23 * 60 + 52 + Math.floor(random() * 6) });
    }
    return plans;
  },
  start: START,
  timeZone: (day) =>
    day >= 40 && day <= 46 ? "Asia/Tokyo" : "America/New_York",
};

export const personas = [steady, lapsed, struggling, messy];
