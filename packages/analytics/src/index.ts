// Product analytics shared by web and native (plan §3). One typed list of
// PostHog events, so both apps send the same names and properties. Events
// carry counts and choices, never word text or anything a learner typed.

export interface AnalyticsEvents {
  onboarding_completed: {
    cyrillic: "yes" | "little" | "no";
    starting_point: "none" | "basics" | "conversational";
    daily_goal: number;
    motivation: string | null;
    pledged: boolean;
    reminder: boolean;
  };
  /** A new account: from the native onboarding step, or the sign-up form. */
  account_created: { from: "onboarding" | "sign_up" };
  /** Each onboarding step reached, to see where learners drop off. */
  onboarding_step: { step: string; index: number };
  paywall_viewed: { from: PaywallSource };
  paywall_dismissed: { from: PaywallSource };
  /** "Start free trial" pressed; payments aren't live yet (M10). */
  trial_requested: { from: PaywallSource; plan: "monthly" | "yearly" };
  onboarding_skipped: Record<string, never>;
  study_round_completed: {
    answered: number;
    new_words: number;
    remembered_share: number;
  };
  alphabet_lesson_finished: {
    lesson: number;
    questions: number;
    correct: number;
  };
  practice_round_finished: {
    /** A practice mode (docs/practice-modes.md). */
    mode: string;
    questions: number;
    first_try: number;
    duration_ms: number;
  };
  word_saved: { saved: boolean };
  /** Taken out of rounds from word detail or a card. */
  word_paused: { reason: "paused" | "known" | "today" };
  set_queued: { set: string; queued: number };
}

export type AnalyticsEvent = keyof AnalyticsEvents;

/** Where the paywall was opened from. */
export type PaywallSource =
  | "onboarding"
  | "first_round"
  | "settings"
  | "practice"
  | "sets"
  | "cards";

/** What each platform's PostHog client is adapted to. */
export interface AnalyticsSink {
  capture: (event: string, properties: Record<string, unknown>) => void;
  identify: (id: string, properties?: Record<string, unknown>) => void;
  reset: () => void;
  captureException: (
    error: unknown,
    properties?: Record<string, unknown>
  ) => void;
}

export interface Analytics {
  track: <E extends AnalyticsEvent>(
    event: E,
    ...properties: AnalyticsEvents[E] extends Record<string, never>
      ? []
      : [AnalyticsEvents[E]]
  ) => void;
  /** Ties events to the learner's user id. */
  identify: (userId: string) => void;
  reset: () => void;
  /**
   * Reports an error a screen caught (an error boundary). Uncaught errors
   * are captured by the SDK itself.
   */
  captureException: (error: unknown, where?: string) => void;
}

/** Wraps a sink so analytics can never break the app. */
export function createAnalytics(sink: AnalyticsSink | null): Analytics {
  const safely = (run: (target: AnalyticsSink) => void) => {
    if (!sink) {
      return;
    }
    try {
      run(sink);
    } catch {
      // Analytics is best effort.
    }
  };
  return {
    captureException: (error, where) =>
      safely((target) =>
        target.captureException(error, where ? { where } : undefined)
      ),
    identify: (userId) => safely((target) => target.identify(userId)),
    reset: () => safely((target) => target.reset()),
    track: (event, ...properties) =>
      safely((target) => target.capture(event, properties[0] ?? {})),
  };
}

/** For builds without a PostHog key, and for tests. */
export const noAnalytics: Analytics = createAnalytics(null);
