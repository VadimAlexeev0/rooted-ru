import type { TodayView } from "@rooted-ru/client/api";
import { offlineSavedLine } from "@rooted-ru/client/offline/copy";
import { landings, summary } from "@rooted-ru/client/study/state";
import type { Landing, StudyState } from "@rooted-ru/client/study/state";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Sprout } from "lucide-react";
import { useEffect } from "react";

import { analytics } from "@/lib/analytics";
import { takeFirstRoundOffer } from "@/lib/billing";
import { offlineRound } from "@/lib/offline";
import { newRound } from "@/lib/round";
import { orpc, timeZone } from "@/utils/orpc";

import { STAGE_LABELS } from "../stage-dot";
import type { Stage } from "../stage-dot";
import { StageGlyph } from "../stage-glyph";

const LANES: readonly Stage[] = ["learning", "growing", "solid", "rooted"];

function Stat({
  delta,
  first = false,
  label,
  value,
}: {
  label: string;
  value: string;
  delta?: number | null;
  first?: boolean;
}) {
  return (
    <div className={cn("grid gap-0.5 py-3.5", !first && "border-l pl-4")}>
      <dt className="text-muted-foreground order-2 text-[13px]">{label}</dt>
      <dd className="order-1 flex items-baseline gap-1">
        <span className="font-headword text-[28px]/[40px] font-semibold">
          {value}
        </span>
        {delta ? (
          <span className="text-stage-solid text-[13px] font-semibold">
            {delta > 0 ? `+${delta}` : delta}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

function LandedWord({ landing }: { landing: Landing }) {
  return (
    <Link
      className="focus-visible:ring-ring/50 inline-flex items-baseline rounded outline-none hover:underline focus-visible:ring-2"
      params={{ slug: landing.word.slug }}
      to="/words/$slug"
    >
      <Stressed
        className="font-headword text-xl/[30px]"
        text={landing.word.lemma}
      />
      {landing.moved === "up" ? (
        <span className="text-stage-solid ml-0.5 text-sm font-semibold">
          ↑<span className="sr-only"> moved up</span>
        </span>
      ) : null}
      {landing.moved === "down" ? (
        <span className="text-forgot ml-0.5 text-sm font-semibold">
          ↓<span className="sr-only"> moved down</span>
        </span>
      ) : null}
    </Link>
  );
}

/** "Where your words landed": one lane per stage, words placed in it. */
function Landed({ state }: { state: StudyState }) {
  const all = landings(state);
  const lanes = LANES.map((stage) => ({
    stage,
    words: all.filter((landing) => landing.stage === stage),
  })).filter((lane) => lane.words.length > 0);
  if (lanes.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-1">
      <h2 className="text-[17px] font-semibold">Where your words landed</h2>
      <ul className="divide-y">
        {lanes.map((lane, index) => (
          <li
            className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both flex items-start gap-3 py-3 duration-300"
            key={lane.stage}
            style={{ animationDelay: `${260 + index * 90}ms` }}
          >
            <span className="text-muted-foreground flex w-[92px] shrink-0 items-center gap-2 pt-[7px] text-[13px] font-medium">
              <StageGlyph stage={lane.stage} />
              {STAGE_LABELS[lane.stage]}
            </span>
            <span className="flex flex-1 flex-wrap gap-x-3.5" lang="ru">
              {lane.words.map((landing) => (
                <LandedWord key={landing.word.id} landing={landing} />
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function headline(remembered: number, rated: number, after?: TodayView) {
  const parts: string[] = [];
  if (rated > 0) {
    parts.push(
      `${remembered} of ${rated} ${rated === 1 ? "answer" : "answers"} right.`
    );
  }
  if (after?.commitment) {
    parts.push(`Day ${after.commitment.day} of ${after.commitment.days} kept.`);
  } else if (after && after.streak > 1) {
    parts.push(`${after.streak} days in a row now.`);
  }
  return parts.join(" ") || "Every word here is now on your schedule.";
}

/** The only place the app celebrates (product spec §7.4, deck redesign). */
export function SessionEnd({
  offline = false,
  recallBefore,
  state,
}: {
  state: StudyState;
  recallBefore: number | null;
  /** Studied from the offline pack: it counts once the browser syncs. */
  offline?: boolean;
}) {
  const navigate = useNavigate();
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { answered, newWords, rememberedShare } = summary(state);
  const rated = state.answered.filter((answer) => answer.rating !== null);
  const remembered = rated.filter((answer) => answer.rating !== "again").length;
  const after: TodayView | undefined = today.data;
  useEffect(() => {
    analytics().track("study_round_completed", {
      answered,
      new_words: newWords.length,
      remembered_share: rememberedShare ?? 0,
    });
    // The tallies are final once the round is complete, so this runs once.
  }, [answered, newWords.length, rememberedShare]);

  const done = async () => {
    // The Premium offer needs a connection; it waits for an online round.
    if (!offline && takeFirstRoundOffer()) {
      await navigate({ search: { from: "first_round" }, to: "/premium" });
      return;
    }
    await navigate({ to: "/today" });
  };

  return (
    <div className="mx-auto grid min-h-svh max-w-xl content-start gap-[26px] px-6 pt-16 pb-8">
      <header className="grid justify-items-start gap-2.5">
        <span className="bg-primary text-primary-foreground animate-in zoom-in-50 grid size-12 place-items-center rounded-full duration-500">
          <Sprout aria-hidden className="size-6" strokeWidth={2} />
        </span>
        <h1 className="font-headword animate-in fade-in slide-in-from-bottom-2 fill-mode-both text-[42px]/[58px] font-semibold tracking-[-0.015em] delay-75 duration-300">
          Round done.
        </h1>
        <p className="text-muted-foreground text-[17px]/6">
          {headline(remembered, rated.length, after)}
        </p>
      </header>

      <dl className="grid grid-cols-3 border-y">
        <Stat
          first
          label="remembered"
          value={
            rememberedShare === null
              ? "–"
              : `${Math.round(rememberedShare * 100)}%`
          }
        />
        <Stat label="new words" value={String(newWords.length)} />
        <Stat
          delta={
            after && recallBefore !== null
              ? after.recallToday - recallBefore
              : null
          }
          label="recall today"
          value={after ? String(after.recallToday) : "–"}
        />
      </dl>

      <Landed state={state} />
      {offline ? (
        <p className="text-muted-foreground text-[15px]/[21px]">
          {offlineSavedLine("this browser")}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 pt-2">
        <Button
          className="bg-primary/12 text-primary hover:bg-primary/18 h-14 rounded-2xl text-[17px] font-semibold"
          onClick={() =>
            navigate({
              search: offline ? offlineRound() : { id: newRound() },
              to: "/study",
            })
          }
        >
          Another round
        </Button>
        <Button
          className="h-14 rounded-2xl text-[17px] font-semibold"
          onClick={done}
        >
          Done
        </Button>
      </div>
    </div>
  );
}
