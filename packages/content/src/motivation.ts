// "Why Russian?" from onboarding (product spec §7.1). Shared by the API,
// which queues starter words from `starterSet`, and the clients, which use
// the labels and the plan line.

export const MOTIVATIONS = [
  "travel",
  "family",
  "partner",
  "work",
  "culture",
  "curious",
] as const;

export type Motivation = (typeof MOTIVATIONS)[number];

export interface MotivationInfo {
  /** The option in onboarding. */
  label: string;
  /** The personal plan's goal line: "Get around in Russian". */
  goal: string;
  /** The Explore set the first new words come from. */
  starterSet: string;
  starterSetTitle: string;
}

export const MOTIVATION: Record<Motivation, MotivationInfo> = {
  culture: {
    goal: "Read, watch and listen in Russian",
    label: "Books, film and music",
    starterSet: "music",
    starterSetTitle: "Music",
  },
  curious: {
    goal: "Build a Russian vocabulary",
    label: "Just curious",
    starterSet: "time",
    starterSetTitle: "Time",
  },
  family: {
    goal: "Talk with family in Russian",
    label: "Family and heritage",
    starterSet: "family",
    starterSetTitle: "Family",
  },
  partner: {
    goal: "Speak with someone you love",
    label: "A partner or friend",
    starterSet: "feelings",
    starterSetTitle: "Feelings",
  },
  travel: {
    goal: "Get around in Russian",
    label: "Travel",
    starterSet: "getting-around",
    starterSetTitle: "Getting around",
  },
  work: {
    goal: "Use Russian at work",
    label: "Work or study",
    starterSet: "jobs",
    starterSetTitle: "Jobs",
  },
};

/** New words a round introduces on average (the engine's cap is 2–10). */
const NEW_WORDS_PER_ROUND = 5;

/**
 * A rough, honest projection for the personal plan: new words after `days`
 * at `roundsPerDay`, rounded down to a friendly number.
 */
export function projectedWords(roundsPerDay: number, days: number): number {
  const words = roundsPerDay * days * NEW_WORDS_PER_ROUND;
  return Math.floor(words / 10) * 10;
}
