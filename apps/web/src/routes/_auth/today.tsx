import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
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
  return goalMet ? "Goal met for today" : "Today's round";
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

  return (
    <AppShell>
      <div className="grid gap-6 pt-4">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-muted-foreground text-sm">
              {DATE.format(new Date(`${data.date}T00:00:00Z`))}
            </p>
            <h1 className="text-[22px]/7 font-semibold">
              {data.streak > 0 ? `${data.streak}-day streak` : "Today"}
            </h1>
          </div>
          <StreakDots week={data.week} />
        </header>

        <section className="bg-card shadow-raised grid gap-4 rounded-xl border p-6">
          {data.activeSession ? (
            <>
              <h2 className="text-lg font-semibold">Your round is waiting</h2>
              <Button
                nativeButton={false}
                render={
                  <Link search={{ id: data.activeSession.id }} to="/study" />
                }
                size="xl"
              >
                Continue ({data.activeSession.remaining} left)
              </Button>
            </>
          ) : null}
          {!data.activeSession && data.next ? (
            <>
              <div className="grid gap-1">
                <h2 className="text-lg font-semibold">
                  {roundHeading(firstDay, goalMet)}
                </h2>
                <p className="text-muted-foreground">{mixLine(data.next)}</p>
              </div>
              <Button
                nativeButton={false}
                render={
                  <Link search={{ id: crypto.randomUUID() }} to="/study" />
                }
                size="xl"
                variant={goalMet ? "secondary" : "default"}
              >
                {goalMet ? "Another round" : "Start"}
              </Button>
            </>
          ) : null}
          {!data.activeSession && !data.next ? (
            <p className="text-muted-foreground">
              Nothing to study right now. Come back later.
            </p>
          ) : null}
        </section>

        {data.studiedWords > 0 ? (
          <section className="bg-card grid gap-1 rounded-lg border p-5">
            <h2 className="text-muted-foreground text-sm">Recall today</h2>
            <p className="font-headword text-[40px]/[44px] font-semibold">
              {data.recallToday}
            </p>
            <p className="text-muted-foreground text-sm">
              You’d likely recall {data.recallToday} of the {data.studiedWords}{" "}
              words you’ve studied today.
            </p>
          </section>
        ) : null}

        {data.wordsToWatch.length > 0 ? (
          <section className="grid gap-3">
            <h2 className="text-sm font-medium">Words to watch</h2>
            <ul className="bg-card divide-y rounded-lg border">
              {data.wordsToWatch.map((word) => (
                <li key={word.slug}>
                  <Link
                    className="hover:bg-muted flex items-baseline justify-between gap-4 px-4 py-3"
                    params={{ slug: word.slug }}
                    to="/words/$slug"
                  >
                    <Stressed
                      className="font-headword text-lg"
                      text={word.lemma}
                    />
                    <span className="text-muted-foreground truncate text-sm">
                      {word.gloss}
                    </span>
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
