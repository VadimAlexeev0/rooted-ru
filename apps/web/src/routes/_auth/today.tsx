import type { TodayView } from "@rooted-ru/client/api";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, Shuffle } from "lucide-react";
import { useEffect } from "react";

import { AppShell } from "@/components/app-shell";
import { StreakDots } from "@/components/streak-dots";
import { orpc, timeZone } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/today")({
  component: Today,
});

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  weekday: "long",
});

/** Match needs a few studied words to deal a round. */
const PRACTICE_MIN_WORDS = 3;

/** Practice shows once the goal is met or nothing is due (spec §7.10). */
function practiceOpen(data: TodayView, goalMet: boolean) {
  return (
    !data.activeSession &&
    (goalMet || !data.next) &&
    data.studiedWords >= PRACTICE_MIN_WORDS
  );
}

function mixLine(next: {
  reviews: number;
  learning: number;
  newWords: number;
  estimatedMinutes: number;
}) {
  const parts: string[] = [];
  const reviews = next.reviews + next.learning;
  if (reviews > 0) {
    parts.push(`${reviews} ${reviews === 1 ? "review" : "reviews"}`);
  }
  if (next.newWords > 0) {
    parts.push(`${next.newWords} new`);
  }
  parts.push(`about ${next.estimatedMinutes} min`);
  return parts.join(" · ");
}

function roundHeading(firstDay: boolean, goalMet: boolean) {
  if (firstDay) {
    return "Your first round is ready";
  }
  return goalMet ? "Goal met. One more?" : "Today's round";
}

/** The streak and the last seven days, in one quiet card. */
function WeekStrip({ streak, week }: Pick<TodayView, "streak" | "week">) {
  let line = "Study today to start a streak";
  if (streak > 0) {
    line = week.at(-1)?.studied ? "Studied today" : "Keep it going today";
  }
  return (
    <section className="bg-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-5 py-4">
      <div className="grid gap-0.5">
        <h2 className="font-semibold">
          {streak > 0 ? `${streak}-day streak` : "No streak yet"}
        </h2>
        <p className="text-muted-foreground text-sm">{line}</p>
      </div>
      <StreakDots week={week} />
    </section>
  );
}

/**
 * The day's one big action. Solid in the palette's colour until the goal is
 * met, then quiet, so the screen stops asking for more.
 */
function RoundCard({
  action,
  count,
  countLabel,
  heading,
  id,
  line,
  quiet = false,
}: {
  action: string;
  count: number;
  countLabel: string;
  heading: string;
  line: string;
  id?: string;
  quiet?: boolean;
}) {
  return (
    <section
      className={cn(
        "grid gap-5 rounded-3xl p-6 sm:p-7",
        quiet ? "bg-card border" : "bg-hero text-hero-foreground shadow-raised"
      )}
    >
      <div className="grid gap-1">
        <h2
          className={cn(
            "font-medium",
            quiet ? "text-muted-foreground" : "text-hero-foreground/80"
          )}
        >
          {heading}
        </h2>
        <p className="flex items-baseline gap-2">
          <span className="font-headword text-[64px]/[1.25] font-semibold tracking-tight">
            {count}
          </span>
          <span
            className={cn(
              "text-xl",
              quiet ? "text-muted-foreground" : "text-hero-foreground/80"
            )}
          >
            {countLabel}
          </span>
        </p>
        <p
          className={
            quiet ? "text-muted-foreground" : "text-hero-foreground/80"
          }
        >
          {line}
        </p>
      </div>
      <Button
        className={cn(
          "h-14 rounded-2xl text-[17px]",
          !quiet &&
            "bg-hero-button text-hero-button-foreground hover:bg-hero-button/90"
        )}
        nativeButton={false}
        render={<Link search={{ id: id ?? crypto.randomUUID() }} to="/study" />}
      >
        {action}
        <ArrowRight className="size-5" />
      </Button>
    </section>
  );
}

/** Today: one primary action, then recall and words to watch (spec §7.2). */
function Today() {
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { data } = today;
  const profile = useQuery(orpc.profile.get.queryOptions());
  const navigate = useNavigate();

  // A learner who hasn't studied or answered the onboarding questions yet
  // gets them first (product spec §7.1).
  const needsOnboarding =
    profile.data?.onboarded === false &&
    data?.studiedWords === 0 &&
    !data.activeSession;
  useEffect(() => {
    if (needsOnboarding) {
      void navigate({ replace: true, to: "/onboarding" });
    }
  }, [needsOnboarding, navigate]);

  if (!data) {
    return (
      <AppShell>
        <div className="grid gap-4 pt-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </AppShell>
    );
  }

  const goalMet = data.goal.done >= data.goal.target;
  const firstDay = data.studiedWords === 0 && !data.activeSession;
  const { activeSession, next } = data;

  return (
    <AppShell>
      <div className="grid gap-5 pt-2 sm:pt-4">
        <header className="grid gap-0.5">
          <p className="text-muted-foreground text-sm font-medium">
            {DATE.format(new Date(`${data.date}T00:00:00Z`))}
          </p>
          <h1 className="text-[32px]/10 font-semibold tracking-tight">Today</h1>
        </header>

        <WeekStrip streak={data.streak} week={data.week} />

        {activeSession ? (
          <RoundCard
            action="Continue"
            count={activeSession.remaining}
            countLabel="left"
            heading="Your round is waiting"
            id={activeSession.id}
            line="Pick up where you stopped. Answers so far are saved."
          />
        ) : null}
        {!activeSession && next ? (
          <RoundCard
            action={goalMet ? "Another round" : "Start"}
            count={next.reviews + next.learning + next.newWords}
            countLabel="words"
            heading={roundHeading(firstDay, goalMet)}
            line={mixLine(next)}
            quiet={goalMet}
          />
        ) : null}
        {!activeSession && !next ? (
          <section className="bg-card grid gap-1 rounded-3xl border p-6">
            <h2 className="text-lg font-semibold">All done for now</h2>
            <p className="text-muted-foreground">
              Nothing is due. Words come back as they start to fade.
            </p>
          </section>
        ) : null}

        {practiceOpen(data, goalMet) ? (
          <Link
            className="bg-card hover:border-primary/50 focus-visible:ring-ring flex items-center gap-4 rounded-2xl border p-5 transition-colors focus-visible:ring-2 focus-visible:outline-none"
            to="/practice"
          >
            <span className="bg-primary/12 text-primary grid size-12 shrink-0 place-items-center rounded-full">
              <Shuffle className="size-5" />
            </span>
            <span className="grid flex-1 gap-0.5">
              <span className="font-semibold">Practice: Match</span>
              <span className="text-muted-foreground text-sm">
                Pair words with their meanings. Doesn’t change your schedule.
              </span>
            </span>
            <ChevronRight className="text-muted-foreground size-4" />
          </Link>
        ) : null}

        {data.studiedWords > 0 ? (
          <Link
            className="bg-card hover:border-primary/50 focus-visible:ring-ring flex items-center gap-4 rounded-2xl border p-5 transition-colors focus-visible:ring-2 focus-visible:outline-none"
            to="/progress"
          >
            <span className="grid flex-1 gap-1">
              <span className="text-muted-foreground text-[13px] font-medium">
                Recall today
              </span>
              <span className="text-[15px]">
                You’d likely recall{" "}
                <strong className="font-semibold">
                  {data.recallToday} of {data.studiedWords}
                </strong>{" "}
                words you’ve studied.
              </span>
            </span>
            <span className="font-headword text-[40px]/[1.5] font-semibold">
              {data.recallToday}
            </span>
            <ChevronRight className="text-muted-foreground size-4" />
          </Link>
        ) : null}

        {data.wordsToWatch.length > 0 ? (
          <section className="grid gap-2">
            <h2 className="text-muted-foreground text-[13px] font-medium">
              Words to watch
            </h2>
            <ul className="bg-card divide-y overflow-hidden rounded-2xl border">
              {data.wordsToWatch.map((word) => (
                <li key={word.slug}>
                  <Link
                    className="hover:bg-muted flex min-h-14 items-center gap-3 px-4 py-3"
                    params={{ slug: word.slug }}
                    to="/words/$slug"
                  >
                    <Stressed
                      className="font-headword text-xl/[1.5]"
                      text={word.lemma}
                    />
                    <span className="text-muted-foreground flex-1 truncate text-[15px]">
                      {word.gloss}
                    </span>
                    <ChevronRight className="text-muted-foreground size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}
