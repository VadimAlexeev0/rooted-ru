import type { TodayView } from "@rooted-ru/client/api";
import { offlineRoundLine } from "@rooted-ru/client/offline/copy";
import { offlineToday } from "@rooted-ru/client/offline/round";
import {
  useOfflineData,
  useOfflineSync,
} from "@rooted-ru/client/offline/use-offline";
import { cannotLoad, useOnline } from "@rooted-ru/client/online";
import { useFlushOutbox } from "@rooted-ru/client/study/outbox";
import { backlogLine } from "@rooted-ru/client/study/pause";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  createFileRoute,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { ArrowRight, ChevronRight, CirclePlus, Shuffle } from "lucide-react";
import { useCallback, useEffect } from "react";

import { AppShell } from "@/components/app-shell";
import { DeckHeader, DeckStack, Headwords } from "@/components/deck";
import { ListGroup, ListRow } from "@/components/list";
import { LoadNotice, OfflineBanner } from "@/components/load-notice";
import { PageHeader } from "@/components/page-header";
import { Sparkline } from "@/components/progress/charts";
import { StageGlyph } from "@/components/stage-glyph";
import { StreakDots } from "@/components/streak-dots";
import { offlineRound, offlineStore } from "@/lib/offline";
import { outbox } from "@/lib/outbox";
import { newRound } from "@/lib/round";
import { client, orpc, timeZone } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/today")({
  component: Today,
});

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  weekday: "long",
});

/** The first practice games need a few studied words to deal a round. */
const PRACTICE_MIN_WORDS = 3;

/** Practice shows once the goal is met or nothing is due (spec §7.10). */
function practiceOpen(data: TodayView, goalMet: boolean) {
  return (
    !data.activeSession &&
    (goalMet || !data.next) &&
    data.studiedWords >= PRACTICE_MIN_WORDS
  );
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

function rhythmCopy(data: TodayView, goalMet: boolean) {
  const { commitment, streak } = data;
  const studiedToday = data.week.at(-1)?.studied === true;
  if (commitment) {
    return {
      hint: studiedToday
        ? `${plural(commitment.studiedDays, "day")} kept of your pledge`
        : "Today’s round keeps your pledge",
      title: `Day ${commitment.day} of ${commitment.days}`,
    };
  }
  if (streak > 0) {
    const left = data.goal.target - data.goal.done;
    let hint = "One round today keeps it";
    if (goalMet) {
      hint = "Today is in. See you tomorrow";
    } else if (studiedToday) {
      hint = `Today is in. ${plural(left, "more round")} for your goal`;
    }
    return { hint, title: `${streak}-day streak` };
  }
  return { hint: "A round a day starts one", title: "No streak yet" };
}

/**
 * The streak, or the pledge while it runs: "Day 3 of 7" says more to a new
 * learner than a streak of two.
 */
function Rhythm({ data, goalMet }: { data: TodayView; goalMet: boolean }) {
  const { hint, title } = rhythmCopy(data, goalMet);
  return (
    <section className="flex flex-wrap items-center justify-between gap-3">
      <div className="grid gap-px">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        <p className="text-muted-foreground text-[13px]">{hint}</p>
      </div>
      <StreakDots today={data.date} week={data.week} />
    </section>
  );
}

/** "8 reviews" with a strength glyph, "4 new" with a plus. */
function Mix({ newWords, reviews }: { reviews: number; newWords: number }) {
  return (
    <p className="text-muted-foreground flex gap-4 text-[15px]">
      {reviews > 0 ? (
        <span className="inline-flex items-center gap-1.5">
          <StageGlyph stage="solid" />
          {plural(reviews, "review")}
        </span>
      ) : null}
      {newWords > 0 ? (
        <span className="inline-flex items-center gap-1.5">
          <CirclePlus aria-hidden className="text-stress size-[15px]" />
          {newWords} new
        </span>
      ) : null}
    </p>
  );
}

const ROUND_BUTTON =
  "h-14 w-full rounded-2xl text-[17px] font-semibold [&_svg]:size-5";

/** The day's one primary action: the round, as a deck of its headwords. */
function Round({ data, goalMet }: { data: TodayView; goalMet: boolean }) {
  const navigate = useNavigate();
  const { activeSession, next } = data;
  if (activeSession) {
    return (
      <DeckStack layers={activeSession.remaining > 1}>
        <DeckHeader
          detail={`${activeSession.remaining} of ${activeSession.total} left`}
          title="Round in progress"
        />
        <Headwords
          preview={activeSession.deck.preview}
          total={activeSession.deck.words}
        />
        <p className="text-muted-foreground text-[15px]">
          Answers so far are saved.
        </p>
        <Button
          className={ROUND_BUTTON}
          nativeButton={false}
          render={<Link search={{ id: activeSession.id }} to="/study" />}
        >
          Continue round
          <ArrowRight />
        </Button>
      </DeckStack>
    );
  }
  if (!next) {
    return (
      <section className="bg-card grid gap-1 rounded-3xl p-[22px]">
        <h2 className="text-[17px] font-semibold">All done for now</h2>
        <p className="text-muted-foreground text-[15px]">
          Nothing is due. Words come back as they start to fade.
        </p>
      </section>
    );
  }
  const backlog = backlogLine(next);
  let title = "Today’s round";
  if (data.studiedWords === 0) {
    title = "Your first round";
  } else if (goalMet) {
    title = "Goal met. One more?";
  }
  return (
    <DeckStack>
      <DeckHeader
        detail={`${plural(next.deck.words, "word")} · ${next.estimatedMinutes} min`}
        title={title}
      />
      <Headwords preview={next.deck.preview} total={next.deck.words} />
      <Mix newWords={next.newWords} reviews={next.reviews + next.learning} />
      {backlog ? (
        <p className="text-muted-foreground text-[15px]/[22px]">{backlog}</p>
      ) : null}
      <Button
        className={ROUND_BUTTON}
        onClick={() => navigate({ search: { id: newRound() }, to: "/study" })}
        variant={goalMet ? "secondary" : "default"}
      >
        {goalMet ? "Another round" : "Start round"}
        <ArrowRight />
      </Button>
    </DeckStack>
  );
}

type OfflineStatus = ReturnType<typeof offlineToday>;

/** Without a connection: a round from the offline pack in this browser. */
function OfflineRound({ status }: { status: OfflineStatus }) {
  const { due, running, waiting } = status;
  return (
    <DeckStack>
      <DeckHeader
        detail={due > 0 ? `${plural(due, "word")} due` : "New words ready"}
        title={running ? "Round in progress" : "Study offline"}
      />
      <p className="text-muted-foreground text-[15px]/[22px]">
        {offlineRoundLine("this browser", waiting)}
      </p>
      <Button
        className={ROUND_BUTTON}
        nativeButton={false}
        render={<Link search={offlineRound(running?.id)} to="/study" />}
      >
        {running ? "Continue round" : "Start round"}
        <ArrowRight />
      </Button>
    </DeckStack>
  );
}

/** Offline study's state while the browser has no connection, else null. */
function useOffline(refresh: () => void): OfflineStatus | null {
  const online = useOnline();
  const data = useOfflineData(offlineStore);
  const router = useRouter();
  const hasPack = Boolean(data?.pack);
  // The study page's scripts load only when it opens; loading them now
  // lets the service worker keep them for a round without a connection.
  useEffect(() => {
    if (online && hasPack) {
      void router.preloadRoute({ search: offlineRound(), to: "/study" });
    }
  }, [hasPack, online, router]);
  useOfflineSync({
    active: online,
    client,
    onSynced: refresh,
    store: offlineStore,
  });
  if (online || !data) {
    return null;
  }
  // oxlint-disable-next-line react/purity -- read fresh on every render; Today re-renders when the data or the connection changes
  const status = offlineToday(data, new Date(), timeZone());
  return status.ready ? status : null;
}

/** Today: one primary action, then recall and words to watch (spec §7.2). */
function Today() {
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const queryClient = useQueryClient();
  // Answers a closed tab or app never sent land now, then Today refreshes.
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
  }, [queryClient]);
  useFlushOutbox(client, outbox, refresh);
  const offline = useOffline(refresh);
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

  if (cannotLoad(today)) {
    if (offline) {
      return (
        <AppShell>
          <div className="grid gap-7">
            <OfflineBanner ready />
            <PageHeader title="Today" />
            <OfflineRound status={offline} />
          </div>
        </AppShell>
      );
    }
    return (
      <AppShell>
        <LoadNotice query={today} />
      </AppShell>
    );
  }
  // Shows the loading state, not Today, while onboarding takes over.
  if (!data || needsOnboarding) {
    return (
      <AppShell>
        <div className="grid gap-5 pt-6">
          <output className="sr-only">Loading…</output>
          <Skeleton className="h-12 w-48" />
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-3xl" />
        </div>
      </AppShell>
    );
  }

  const goalMet = data.goal.done >= data.goal.target;

  // Desktops: the round on the left, how it's going on the right. Phones
  // read the two columns one after the other.
  return (
    <AppShell wide>
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-14">
        <div className="grid content-start gap-7 lg:col-span-2">
          <OfflineBanner ready={offline !== null} />
          <PageHeader
            eyebrow={DATE.format(new Date(`${data.date}T00:00:00Z`))}
            title="Today"
          />
        </div>
        <div className="contents lg:grid lg:content-start lg:gap-7">
          <div className="grid gap-[22px]">
            <Rhythm data={data} goalMet={goalMet} />
            {offline ? (
              <OfflineRound status={offline} />
            ) : (
              <Round data={data} goalMet={goalMet} />
            )}
          </div>

          {practiceOpen(data, goalMet) ? (
            <ListGroup>
              <ListRow
                chevron
                detail="Games for stress, cases, aspect and more. Your schedule stays as it is."
                label="Practice"
                leading={
                  <span className="bg-primary/12 text-primary grid size-9 place-items-center rounded-full">
                    <Shuffle aria-hidden className="size-[18px]" />
                  </span>
                }
                to="/practice"
              />
            </ListGroup>
          ) : null}
        </div>

        <div className="contents lg:grid lg:content-start lg:gap-7 lg:pt-1">
          {data.studiedWords > 0 ? (
            <Link
              className="focus-visible:ring-ring/50 flex items-center gap-3.5 rounded-xl px-0.5 outline-none focus-visible:ring-2"
              to="/progress"
            >
              <span className="grid flex-1">
                <span className="text-muted-foreground text-[13px] font-semibold">
                  Recall today
                </span>
                <span className="flex items-baseline gap-2">
                  <span className="font-headword text-[40px]/[56px] font-semibold tracking-[-0.01em]">
                    {data.recallToday}
                  </span>
                  <span className="text-muted-foreground text-[15px]">
                    of {plural(data.studiedWords, "word")} you’ve studied
                  </span>
                </span>
              </span>
              <Sparkline values={data.recallHistory} />
              <ChevronRight
                aria-hidden
                className="text-muted-foreground size-[18px]"
              />
            </Link>
          ) : null}

          {data.wordsToWatch.length > 0 ? (
            <ListGroup header="Words to watch">
              {data.wordsToWatch.map((word) => (
                <ListRow
                  accessory={<StageGlyph stage={word.stage} />}
                  chevron
                  key={word.slug}
                  label={
                    <span className="flex min-w-0 items-baseline gap-3">
                      <Stressed
                        className="font-headword text-[21px]/[30px]"
                        text={word.lemma}
                      />
                      <span className="text-muted-foreground min-w-0 flex-1 truncate text-[15px]">
                        {word.gloss}
                      </span>
                    </span>
                  }
                  params={{ slug: word.slug }}
                  to="/words/$slug"
                />
              ))}
            </ListGroup>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
