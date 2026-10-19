import { formatHour } from "@rooted-ru/client/account/reminders";
import { MOTIVATION, MOTIVATIONS, projectedWords } from "@rooted-ru/content";
import type { Motivation } from "@rooted-ru/content";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Heart,
  Home,
  Mail,
  MailX,
  Moon,
  Plane,
  Sparkles,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  Target,
  Utensils,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { HoldToCommit } from "@/components/onboarding/hold-to-commit";
import { Paywall } from "@/components/premium/paywall";
import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { newRound } from "@/lib/round";
import { client, orpc, timeZone } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/onboarding")({
  component: Onboarding,
  head: () => ({ meta: [{ title: "Welcome · Rooted Russian" }] }),
});

type Cyrillic = "yes" | "little" | "no";
type StartingPoint = "none" | "basics" | "conversational";

const STEPS = [
  "name",
  "motivation",
  "cyrillic",
  "level",
  "time",
  "reminder",
  "plan",
  "pledge",
  "premium",
  "build",
] as const;
type Step = (typeof STEPS)[number];
/** Steps under the progress bar; the paywall and the build stand alone. */
const QUESTIONS = STEPS.indexOf("premium");
const PLEDGE_DAYS = 7;
const PLAN_DAYS = 30;

const MOTIVATION_ICONS: Record<Motivation, LucideIcon> = {
  culture: Clapperboard,
  curious: Sparkles,
  family: Home,
  partner: Heart,
  travel: Plane,
  work: Briefcase,
};

interface Answers {
  name: string;
  motivation: Motivation | null;
  cyrillic: Cyrillic | null;
  starting: StartingPoint | null;
  rounds: number;
  pledged: boolean;
  /** The local hour for reminder emails, "off" for none, null unasked. */
  reminder: number | "off" | null;
  /** Skipped the questions: keep the defaults. */
  skipped: boolean;
}

const EMPTY: Answers = {
  cyrillic: null,
  motivation: null,
  name: "",
  pledged: false,
  reminder: null,
  rounds: 1,
  skipped: false,
  starting: null,
};

/** Reminder emails go out on the hour (the hourly cron). */
const REMINDER_HOURS = [
  { hour: 8, icon: Sunrise, label: "Morning" },
  { hour: 12, icon: Utensils, label: "Lunchtime" },
  { hour: 18, icon: Sunset, label: "Evening" },
  { hour: 21, icon: Moon, label: "Before bed" },
] as const;

// The answers so far survive a reload (or a trip to the paywall's
// checkout), for this tab only: nothing is saved to the account until the end.
const SAVED = "rooted-ru:onboarding";

interface Saved {
  answers: Answers;
  index: number;
}

function savedProgress(): Saved | null {
  try {
    const raw = sessionStorage.getItem(SAVED);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function saveProgress(saved: Saved | null) {
  try {
    if (saved) {
      sessionStorage.setItem(SAVED, JSON.stringify(saved));
    } else {
      sessionStorage.removeItem(SAVED);
    }
  } catch {
    // Private windows can refuse storage; a reload then starts over.
  }
}

interface Choice<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
  icon?: LucideIcon;
}

const ARROWS = new Set(["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"]);

/**
 * Big rows as a real radio group; picking one moves on after a beat, so each
 * row ends in a chevron rather than a radio dot. Arrow keys only select, as
 * in any radio group; Enter or Space then moves on.
 */
function Choices<T extends string | number>({
  legend,
  onPick,
  onSelect,
  options,
  value,
}: {
  legend: string;
  options: readonly Choice<T>[];
  value: T | null;
  onPick: (value: T) => void;
  onSelect: (value: T) => void;
}) {
  const arrowed = useRef(false);
  return (
    <fieldset className="grid gap-2.5">
      <legend className="sr-only">{legend}</legend>
      {options.map((option, index) => {
        const checked = value === option.value;
        const Icon = option.icon;
        return (
          <label
            className={cn(
              "bg-card animate-in fade-in slide-in-from-bottom-2 fill-mode-both has-focus-visible:ring-ring/50 group flex min-h-[60px] cursor-pointer items-center gap-3.5 rounded-[18px] border-2 px-4 py-3 transition-[border-color,scale] duration-300 active:scale-[0.985] has-focus-visible:ring-2",
              checked
                ? "border-primary"
                : "hover:border-foreground/10 border-transparent"
            )}
            key={String(option.value)}
            style={{ animationDelay: `${60 + index * 35}ms` }}
          >
            <input
              checked={checked}
              className="sr-only"
              name={legend}
              onChange={() => {
                if (arrowed.current) {
                  arrowed.current = false;
                  onSelect(option.value);
                } else {
                  onPick(option.value);
                }
              }}
              onKeyDown={(event) => {
                if (ARROWS.has(event.key)) {
                  arrowed.current = true;
                } else if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onPick(option.value);
                }
              }}
              type="radio"
              value={String(option.value)}
            />
            {Icon ? (
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-full transition-colors",
                  checked
                    ? "bg-primary text-primary-foreground"
                    : "bg-foreground/6"
                )}
              >
                <Icon aria-hidden className="size-[18px]" />
              </span>
            ) : null}
            <span className="grid flex-1 gap-0.5">
              <span className="text-[17px] font-semibold">{option.label}</span>
              {option.hint ? (
                <span className="text-muted-foreground text-sm">
                  {option.hint}
                </span>
              ) : null}
            </span>
            {checked ? (
              <Check aria-hidden className="text-primary size-5 shrink-0" />
            ) : (
              <ChevronRight
                aria-hidden
                className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
              />
            )}
          </label>
        );
      })}
    </fieldset>
  );
}

function Heading({ hint, title }: { title: string; hint?: string }) {
  return (
    <div className="grid content-start gap-2">
      <h1 className="font-headword text-[30px]/[42px] font-semibold tracking-[-0.01em] lg:text-[44px]/[54px]">
        {title}
      </h1>
      {hint ? (
        <p className="text-muted-foreground text-base/[23px] lg:text-lg/[27px]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** The plan's 30-day line: rises fast at first, then steadily. */
function Projection() {
  const W = 300;
  const H = 96;
  const line = `M2 ${H - 4} C 70 ${H - 30}, 150 40, ${W - 8} 10`;
  return (
    <div className="grid gap-2">
      <svg
        aria-hidden
        className="text-primary h-24 w-full overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${W} ${H}`}
      >
        <defs>
          <linearGradient id="plan-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity={0.22} />
            <stop offset="1" stopColor="currentColor" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={`${line} L ${W - 8} ${H} L 2 ${H} Z`} fill="url(#plan-fill)" />
        <path
          d={line}
          fill="none"
          pathLength={1}
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
        />
        <path
          className="stroke-border"
          d={`M2 ${H - 0.5} L ${W} ${H - 0.5}`}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="text-muted-foreground flex justify-between text-xs">
        <span>Today</span>
        <span>Day {PLAN_DAYS}</span>
      </div>
    </div>
  );
}

function PlanLine({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="bg-primary/12 text-primary grid size-8 shrink-0 place-items-center rounded-full">
        <Icon aria-hidden className="size-4" />
      </span>
      <span className="flex-1 text-base/[22px]">{text}</span>
    </li>
  );
}

type Built =
  | { status: "working" }
  | { status: "failed" }
  | {
      status: "ready";
      words: number;
      minutes: number;
      preview: { lemma: string }[];
    };

/** The deck appearing: first-round headwords dealt in one by one. */
function FirstDeck({ built }: { built: Extract<Built, { status: "ready" }> }) {
  const shown = built.preview.slice(0, 5);
  return (
    <section className="bg-card animate-in fade-in slide-in-from-bottom-3 grid gap-4 rounded-[24px] p-5 shadow-[0_8px_24px_rgba(28,33,29,0.08)] duration-400">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] font-semibold">First round</h2>
        <p className="text-muted-foreground text-[15px]">
          {built.words} words · {built.minutes} min
        </p>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-4" lang="ru">
        {shown.map((item, index) => (
          <span
            className="animate-in fade-in slide-in-from-bottom-3 fill-mode-both duration-500"
            key={item.lemma}
            style={{ animationDelay: `${220 + index * 140}ms` }}
          >
            {/* Fading by position sits on an inner span: the entering
                animation owns the outer one's opacity. */}
            <span style={{ opacity: 1 - index * 0.13 }}>
              <Stressed
                className="font-headword text-[30px]/[42px]"
                text={item.lemma}
              />
            </span>
          </span>
        ))}
        {built.words > shown.length ? (
          <span
            className="text-muted-foreground animate-in fade-in fill-mode-both text-[17px] font-medium"
            lang="en"
            style={{ animationDelay: `${220 + shown.length * 140}ms` }}
          >
            +{built.words - shown.length} more
          </span>
        ) : null}
      </p>
    </section>
  );
}

/** What each step gets: the answers so far and ways to change them. */
interface StepProps {
  answers: Answers;
  name: string;
  update: (patch: Partial<Answers>) => void;
  /** Records a pick and moves on after a beat, so the choice is seen. */
  pick: (patch: Partial<Answers>) => void;
  next: () => void;
  later: (run: () => void, ms: number) => void;
}

interface StepView {
  body: ReactNode;
  footer?: ReactNode;
}

const bigButton = "h-14 w-full rounded-2xl text-[17px] font-semibold";

function nameStep({
  answers,
  name,
  next: advance,
  update,
}: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="So your plan feels like yours."
          title="What should we call you?"
        />
        <form
          id="name-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (name) {
              advance();
            }
          }}
        >
          <input
            aria-label="Your first name"
            autoCapitalize="words"
            // oxlint-disable-next-line jsx-a11y/autocomplete-valid -- a valid token the rule doesn't know
            autoComplete="given-name"
            // The first question; the page is nothing but this field.
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            className="bg-card placeholder:text-muted-foreground focus-visible:ring-ring/50 h-[60px] w-full rounded-[18px] px-5 text-xl outline-none focus-visible:ring-2"
            maxLength={40}
            onChange={(event) => update({ name: event.target.value })}
            placeholder="Your first name"
            value={answers.name}
          />
        </form>
      </>
    ),
    footer: (
      <Button
        className={bigButton}
        disabled={!name}
        form="name-form"
        type="submit"
      >
        Continue
      </Button>
    ),
  };
}

function motivationStep({ answers, name, pick, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="We’ll pick your first words to match."
          title={name ? `Why Russian, ${name}?` : "Why Russian?"}
        />
        <Choices
          legend="Why Russian?"
          onPick={(value) => pick({ motivation: value })}
          onSelect={(value) => update({ motivation: value })}
          options={MOTIVATIONS.map((value) => ({
            icon: MOTIVATION_ICONS[value],
            label: MOTIVATION[value].label,
            value,
          }))}
          value={answers.motivation}
        />
      </>
    ),
  };
}

function cyrillicStep({ answers, pick, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="Russian is written in Cyrillic."
          title="Can you read this?"
        />
        {/* A word to try, so the answer comes from reading, not guessing. */}
        <p className="animate-in fade-in fill-mode-both py-2 text-center delay-100 duration-500">
          <Stressed
            className="font-headword text-[60px]/[76px] font-normal"
            text="приве́т"
          />
        </p>
        <Choices
          legend="Can you read Cyrillic?"
          onPick={(value) => pick({ cyrillic: value })}
          onSelect={(value) => update({ cyrillic: value })}
          options={[
            { label: "Yes", value: "yes" },
            { label: "A little", value: "little" },
            {
              hint: "We’ll start with the alphabet. It takes about ten minutes.",
              label: "Not yet",
              value: "no",
            },
          ]}
          value={answers.cyrillic}
        />
      </>
    ),
  };
}

function levelStep({ answers, pick, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="A rough guess is fine. Your first rounds fine-tune it."
          title="How much Russian do you know?"
        />
        <Choices
          legend="How much Russian do you know?"
          onPick={(value) => pick({ starting: value })}
          onSelect={(value) => update({ starting: value })}
          options={[
            {
              hint: "Starting from the very first words",
              label: "None yet",
              value: "none",
            },
            {
              hint: "Greetings, numbers, a few phrases",
              label: "Some basics",
              value: "basics",
            },
            {
              hint: "I get by in everyday talk",
              label: "I can hold a conversation",
              value: "conversational",
            },
          ]}
          value={answers.starting}
        />
      </>
    ),
  };
}

function timeStep({ answers, pick, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="Short and daily beats long and rare. You can change it later."
          title="How much time a day?"
        />
        <Choices
          legend="How much time a day?"
          onPick={(value) => pick({ rounds: value })}
          onSelect={(value) => update({ rounds: value })}
          options={[
            { hint: "1 round a day", icon: Sun, label: "5 minutes", value: 1 },
            {
              hint: "2 rounds a day",
              icon: Clock,
              label: "10 minutes",
              value: 2,
            },
            {
              hint: "3 rounds a day",
              icon: Target,
              label: "15 minutes",
              value: 3,
            },
          ]}
          value={answers.rounds}
        />
      </>
    ),
  };
}

function reminderStep({ answers, pick, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="One short email on days you have words to review and haven’t studied yet. Turn it off any time."
          title="Want a reminder email?"
        />
        <Choices
          legend="Reminder email"
          onPick={(value) => pick({ reminder: value })}
          onSelect={(value) => update({ reminder: value })}
          options={[
            ...REMINDER_HOURS.map((option) => ({
              hint: formatHour(option.hour),
              icon: option.icon,
              label: option.label,
              value: option.hour as number | "off",
            })),
            { icon: MailX, label: "No emails", value: "off" },
          ]}
          value={answers.reminder}
        />
      </>
    ),
  };
}

function planStep({ answers, name, next }: StepProps): StepView {
  const motivation = answers.motivation ? MOTIVATION[answers.motivation] : null;
  const words = projectedWords(answers.rounds, PLAN_DAYS);
  const firstWords =
    answers.cyrillic === "no"
      ? "Start with the alphabet, then your first words"
      : `First words from ${motivation?.starterSetTitle ?? "the most common Russian"}`;
  return {
    body: (
      <>
        <Heading
          title={name ? `${name}, here’s your plan` : "Here’s your plan"}
        />
        <section className="bg-card animate-in fade-in slide-in-from-bottom-2 fill-mode-both grid gap-5 rounded-[24px] p-5 delay-75 duration-300">
          <ul className="grid gap-3.5">
            <PlanLine
              icon={Target}
              text={motivation?.goal ?? "Build a Russian vocabulary"}
            />
            <PlanLine
              icon={Clock}
              text={`${answers.rounds} ${answers.rounds === 1 ? "round" : "rounds"} a day, about ${answers.rounds * 5} minutes`}
            />
            <PlanLine icon={Sprout} text={firstWords} />
            {typeof answers.reminder === "number" ? (
              <PlanLine
                icon={Mail}
                text={`A reminder email at ${formatHour(answers.reminder)} if you haven’t studied`}
              />
            ) : null}
          </ul>
          <hr className="border-border" />
          <p className="grid gap-1">
            <span className="text-muted-foreground text-[13px] font-semibold">
              In {PLAN_DAYS} days
            </span>
            <span className="font-headword text-[34px]/[48px] font-semibold">
              about {words} words
            </span>
          </p>
          <Projection />
        </section>
      </>
    ),
    footer: (
      <Button className={bigButton} onClick={next}>
        Continue
      </Button>
    ),
  };
}

function pledgeStep({ answers, later, next, update }: StepProps): StepView {
  return {
    body: (
      <>
        <Heading
          hint="Words stick when you meet them a little every day. Make a promise to yourself."
          title={`Commit to ${PLEDGE_DAYS} days`}
        />
        <div className="grid justify-items-center gap-4 pt-6">
          <HoldToCommit
            label={`Commit to ${PLEDGE_DAYS} days`}
            onCommit={() => {
              update({ pledged: true });
              later(next, 900);
            }}
          />
          <p aria-live="polite" className="text-muted-foreground text-[15px]">
            {answers.pledged
              ? "Day 1 starts today."
              : "Hold until all seven days fill"}
          </p>
        </div>
      </>
    ),
    footer: answers.pledged ? null : (
      <Button
        className="text-muted-foreground h-12 w-full text-[15px]"
        onClick={next}
        variant="ghost"
      >
        Not now
      </Button>
    ),
  };
}

const QUESTION_VIEWS: Record<
  Exclude<Step, "premium" | "build">,
  (props: StepProps) => StepView
> = {
  cyrillic: cyrillicStep,
  level: levelStep,
  motivation: motivationStep,
  name: nameStep,
  plan: planStep,
  pledge: pledgeStep,
  reminder: reminderStep,
  time: timeStep,
};

/** The step index, its direction of travel, and a timer for delayed moves. */
function useSteps(initial: number) {
  const [index, setIndex] = useState(initial);
  const [direction, setDirection] = useState<1 | -1>(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const later = useCallback(
    (run: () => void, ms: number) => {
      cancel();
      timer.current = setTimeout(run, ms);
    },
    [cancel]
  );
  const go = useCallback(
    (to: Step) => {
      cancel();
      const target = STEPS.indexOf(to);
      setDirection(target >= index ? 1 : -1);
      setIndex(target);
    },
    [cancel, index]
  );
  const next = useCallback(() => {
    setDirection(1);
    setIndex((current) => Math.min(current + 1, STEPS.length - 1));
  }, []);
  const back = useCallback(() => {
    cancel();
    setDirection(-1);
    setIndex((current) => Math.max(current - 1, 0));
  }, [cancel]);
  useEffect(() => cancel, [cancel]);
  return { back, direction, go, index, later, next };
}

/** The bar above the questions: back, progress, and skip on the early ones. */
function TopBar({
  index,
  onBack,
  onSkip,
}: {
  index: number;
  onBack: () => void;
  onSkip: () => void;
}) {
  if (index >= QUESTIONS) {
    return <div className="h-12" />;
  }
  return (
    // The chevron and Skip line up optically with the column's edges.
    <div className="-mr-1 -ml-3 flex h-12 items-center gap-3">
      {index > 0 ? (
        <button
          aria-label="Back"
          className="hover:bg-foreground/5 focus-visible:ring-ring/50 grid size-9 place-items-center rounded-full outline-none focus-visible:ring-2"
          onClick={onBack}
          type="button"
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
      ) : (
        <span className="size-9" />
      )}
      <progress
        aria-label={`Step ${index + 1} of ${QUESTIONS}`}
        className="bg-foreground/8 [&::-webkit-progress-bar]:bg-foreground/8 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-value]:bg-primary h-1.5 flex-1 appearance-none overflow-hidden rounded-full [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:transition-[width] [&::-webkit-progress-value]:duration-300"
        max={QUESTIONS}
        value={index + 1}
      />
      {index < STEPS.indexOf("plan") ? (
        <button
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 relative h-9 rounded-md px-1 text-[15px] font-medium outline-none after:absolute after:-inset-x-2.5 after:-inset-y-1 after:content-[''] focus-visible:ring-2"
          onClick={onSkip}
          type="button"
        >
          Skip
        </button>
      ) : (
        <span className="size-9" />
      )}
    </div>
  );
}

/**
 * Onboarding (product spec §7.1, redesigned 15 Oct 2026): a few personal
 * questions, a plan and a pledge, Premium, then the first round. Nothing is
 * saved until the end, and the first round follows without an empty Today.
 */
function Onboarding() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { session } = Route.useRouteContext();
  // Rendered only in the browser (the _auth layout has ssr: false).
  const saved = useMemo(() => savedProgress(), []);
  // A reload lands back on the question, never mid-build.
  const {
    back,
    direction,
    go,
    index,
    later,
    next: forward,
  } = useSteps(Math.min(saved?.index ?? 0, QUESTIONS));
  const [answers, setAnswers] = useState<Answers>(
    () =>
      saved?.answers ?? {
        ...EMPTY,
        // A name from the account (or a sign-in provider) is the default.
        name: session.data?.user.name ?? "",
      }
  );
  const [built, setBuilt] = useState<Built>({ status: "working" });
  const step: Step = STEPS[index] ?? "name";

  const update = useCallback(
    (patch: Partial<Answers>) =>
      setAnswers((current) => ({ ...current, ...patch })),
    []
  );

  useEffect(() => {
    analytics().track("onboarding_step", { index, step });
  }, [index, step]);

  useEffect(() => {
    if (step !== "build") {
      saveProgress({ answers, index });
    }
  }, [answers, index, step]);

  /** Saves the answers and fetches the first round's deck. */
  const build = async () => {
    setBuilt({ status: "working" });
    try {
      const name = answers.name.trim();
      if (name) {
        await authClient.updateUser({ name }).catch(() => null);
      }
      const zone = timeZone();
      const profile = answers.skipped
        ? await client.profile.skipOnboarding({ timeZone: zone })
        : await client.profile.onboard({
            commitDays: answers.pledged ? PLEDGE_DAYS : undefined,
            cyrillic: answers.cyrillic ?? "yes",
            dailyGoal: answers.rounds,
            motivation: answers.motivation ?? undefined,
            ...(typeof answers.reminder === "number"
              ? { emailReminders: true, reminderHour: answers.reminder }
              : {}),
            startingPoint: answers.starting ?? "none",
            timeZone: zone,
          });
      // Cache the profile first, so Today never mistakes the learner for new.
      queryClient.setQueryData(orpc.profile.get.queryKey(), profile);
      const today = await queryClient.fetchQuery(
        orpc.study.today.queryOptions({ input: { timeZone: zone } })
      );
      if (answers.skipped) {
        analytics().track("onboarding_skipped");
      } else {
        analytics().track("onboarding_completed", {
          cyrillic: answers.cyrillic ?? "yes",
          daily_goal: answers.rounds,
          motivation: answers.motivation,
          pledged: answers.pledged,
          reminder: typeof answers.reminder === "number",
          starting_point: answers.starting ?? "none",
        });
      }
      saveProgress(null);
      const { next } = today;
      setBuilt({
        minutes: next?.estimatedMinutes ?? 5,
        preview: next?.deck.preview ?? [],
        status: "ready",
        words: next?.deck.words ?? 0,
      });
    } catch {
      setBuilt({ status: "failed" });
    }
  };

  const startFirstRound = async () => {
    if (answers.cyrillic === "no") {
      await navigate({
        replace: true,
        search: { first: true },
        to: "/alphabet",
      });
      return;
    }
    await navigate({ replace: true, search: { id: newRound() }, to: "/study" });
  };

  if (step === "premium") {
    return (
      <div className="animate-in fade-in duration-300">
        <Paywall
          from="onboarding"
          onClose={async () => {
            forward();
            await build();
          }}
        />
      </div>
    );
  }

  const name = answers.name.trim();
  const view =
    step === "build"
      ? buildView(answers, built, build, startFirstRound)
      : QUESTION_VIEWS[step]({
          answers,
          later,
          name,
          next: forward,
          pick: (patch) => {
            update(patch);
            later(forward, 280);
          },
          update,
        });

  return (
    // On desktops the question sits on the left and the answers on the
    // right, with the button right under them instead of at the window's foot.
    <div className="mx-auto flex min-h-svh max-w-md flex-col px-5 pt-3 pb-6 lg:max-w-5xl lg:px-10">
      <TopBar
        index={index}
        onBack={back}
        onSkip={() => {
          update({ skipped: true });
          go("premium");
        }}
      />
      <main
        className={cn(
          "animate-in fade-in flex flex-1 flex-col gap-7 pt-6 pb-6 duration-300 ease-out",
          "lg:mt-[12vh] lg:grid lg:flex-none lg:grid-cols-[minmax(0,1fr)_28rem] lg:content-start lg:gap-x-20 lg:gap-y-0 lg:pt-0 lg:[&>*+*+*]:mt-7 lg:[&>*:first-child]:row-span-6 lg:[&>*:not(:first-child)]:col-start-2",
          direction > 0 ? "slide-in-from-right-6" : "slide-in-from-left-6"
        )}
        key={step}
      >
        {view.body}
      </main>
      {view.footer ? (
        <div className="pt-2 lg:ml-auto lg:w-[28rem]">{view.footer}</div>
      ) : null}
    </div>
  );
}

/** The last step: the first round, built, then started. */
function buildView(
  answers: Answers,
  built: Built,
  retry: () => Promise<void>,
  start: () => Promise<void>
): StepView {
  const name = answers.name.trim();
  if (built.status === "ready") {
    return {
      body: (
        <>
          <Heading
            hint={
              answers.pledged
                ? `Day 1 of ${PLEDGE_DAYS}. Let’s begin.`
                : "Let’s begin."
            }
            title={
              name
                ? `${name}, your first round is ready`
                : "Your first round is ready"
            }
          />
          {built.preview.length > 0 ? <FirstDeck built={built} /> : null}
        </>
      ),
      footer: (
        <div className="animate-in fade-in fill-mode-both delay-700">
          <Button className={bigButton} onClick={start}>
            {answers.cyrillic === "no"
              ? "Start with the alphabet"
              : "Start round"}
          </Button>
        </div>
      ),
    };
  }
  return {
    body: (
      <div className="grid flex-1 content-center gap-5 pb-24">
        {built.status === "failed" ? (
          <>
            <Heading
              hint="Check your connection and try again."
              title="Couldn’t build your round"
            />
            <Button className={bigButton} onClick={retry} variant="secondary">
              Try again
            </Button>
          </>
        ) : (
          <p
            aria-live="polite"
            className="text-muted-foreground text-center text-[17px] font-medium"
          >
            Building your first round…
          </p>
        )}
      </div>
    ),
  };
}
