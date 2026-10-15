import type { TodayView } from "@rooted-ru/client/api";
import { summary } from "@rooted-ru/client/study/state";
import type { StudyState } from "@rooted-ru/client/study/state";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { orpc, timeZone } from "@/utils/orpc";

import { StreakDots } from "../streak-dots";

/** After a guest's round: keep it by making an account (§7.1 step 6). */
function SaveProgress() {
  const { data: session } = authClient.useSession();
  const [dismissed, setDismissed] = useState(false);
  if (!session?.user.isAnonymous || dismissed) {
    return null;
  }
  return (
    <section className="border-primary/40 bg-card grid gap-3 rounded-lg border p-5">
      <h2 className="font-semibold">Save your progress</h2>
      <p className="text-muted-foreground text-sm">
        Make a free account to keep these words on every device.
      </p>
      <div className="flex gap-2">
        <Button
          nativeButton={false}
          render={<Link search={{ mode: "signup" }} to="/login" />}
        >
          Save my progress
        </Button>
        <Button onClick={() => setDismissed(true)} variant="ghost">
          Not now
        </Button>
      </div>
    </section>
  );
}

/** The only place the app celebrates (product spec §7.4). */
export function SessionEnd({
  recallBefore,
  state,
}: {
  state: StudyState;
  recallBefore: number | null;
}) {
  const navigate = useNavigate();
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { answered, newWords, rememberedShare } = summary(state);
  const after: TodayView | undefined = today.data;
  useEffect(() => {
    analytics().track("study_round_completed", {
      answered,
      new_words: newWords.length,
      remembered_share: rememberedShare ?? 0,
    });
    // The tallies are final once the round is complete, so this runs once.
  }, [answered, newWords.length, rememberedShare]);

  return (
    <div className="mx-auto grid min-h-svh max-w-xl content-center gap-8 px-4 py-10 sm:px-6">
      <header className="grid gap-2 text-center">
        <h1 className="font-headword text-4xl font-semibold">Round done.</h1>
        <p className="text-muted-foreground">
          {answered} cards
          {rememberedShare === null
            ? ""
            : ` · ${Math.round(rememberedShare * 100)}% remembered`}
        </p>
      </header>

      {newWords.length > 0 ? (
        <section className="grid gap-3">
          <h2 className="text-sm font-medium">New words</h2>
          <ul className="flex flex-wrap gap-2">
            {newWords.map((word) => (
              <li key={word.id}>
                <Link
                  className="bg-card hover:bg-muted inline-flex rounded-md border px-3 py-1.5"
                  params={{ slug: word.slug }}
                  to="/words/$slug"
                >
                  <Stressed className="font-headword" text={word.lemma} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {after ? (
        <section className="bg-card grid gap-4 rounded-lg border p-5">
          <div className="grid gap-1">
            <h2 className="text-muted-foreground text-sm">Recall today</h2>
            <p className="font-headword text-[40px]/[44px] font-semibold">
              {recallBefore !== null && recallBefore !== after.recallToday ? (
                <>
                  <span className="text-muted-foreground text-2xl">
                    {recallBefore} →{" "}
                  </span>
                  {after.recallToday}
                </>
              ) : (
                after.recallToday
              )}
            </p>
            <p className="text-muted-foreground text-sm">
              You’d likely recall {after.recallToday} words today.
            </p>
          </div>
          <StreakDots week={after.week} />
        </section>
      ) : null}

      <SaveProgress />

      <div className="grid grid-cols-2 gap-3">
        <Button
          onClick={() => {
            void navigate({
              search: { id: crypto.randomUUID() },
              to: "/study",
            });
          }}
          size="xl"
          variant="secondary"
        >
          Another round
        </Button>
        <Button nativeButton={false} render={<Link to="/today" />} size="xl">
          Done
        </Button>
      </div>
    </div>
  );
}
