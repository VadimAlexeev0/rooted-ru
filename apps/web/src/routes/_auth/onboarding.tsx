import type { ApiOutputs } from "@rooted-ru/client/api";
import { Button } from "@rooted-ru/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { OptionGroup } from "@/components/option-group";
import type { Option } from "@/components/option-group";
import { Wordmark } from "@/components/wordmark";
import { analytics } from "@/lib/analytics";
import { orpc, timeZone } from "@/utils/orpc";

type ProfileView = ApiOutputs["profile"]["get"];

export const Route = createFileRoute("/_auth/onboarding")({
  component: Onboarding,
});

type Cyrillic = "yes" | "little" | "no";
type StartingPoint = "none" | "basics" | "conversational";
type Goal = "1" | "2" | "3";

const CYRILLIC: Option<Cyrillic>[] = [
  { label: "Yes", value: "yes" },
  { label: "A little", value: "little" },
  { hint: "We’ll start with the alphabet.", label: "Not yet", value: "no" },
];

const STARTING: Option<StartingPoint>[] = [
  { label: "None", value: "none" },
  { label: "Some basics", value: "basics" },
  { label: "I can hold a conversation", value: "conversational" },
];

const GOALS: Option<Goal>[] = [
  { hint: "About 5 minutes", label: "1 round a day", value: "1" },
  { hint: "About 10 minutes", label: "2 rounds a day", value: "2" },
  { hint: "About 15 minutes", label: "3 rounds a day", value: "3" },
];

const STEPS = [
  {
    hint: "Russian is written in Cyrillic.",
    title: "Can you read Cyrillic?",
  },
  {
    hint: "A rough guess is fine. It sorts itself out within a round or two.",
    title: "How much Russian do you know?",
  },
  {
    hint: "You can change this any time in settings.",
    title: "How much a day?",
  },
] as const;

/** Three questions, then straight into a first round (product spec §7.1). */
function Onboarding() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [cyrillic, setCyrillic] = useState<Cyrillic | null>(null);
  const [starting, setStarting] = useState<StartingPoint | null>(null);
  const [goal, setGoal] = useState<Goal>("1");

  // Cache the new profile first, so Today's onboarding check can't bounce
  // the learner back here while it refetches.
  const firstRound = async (profile: ProfileView) => {
    queryClient.setQueryData(orpc.profile.get.queryKey(), profile);
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
    const next = { cyrillic: profile.cyrillic };
    if (next.cyrillic === "no") {
      await navigate({ search: { first: true }, to: "/alphabet" });
      return;
    }
    await navigate({ search: { id: crypto.randomUUID() }, to: "/study" });
  };

  const onboard = useMutation(
    orpc.profile.onboard.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: (profile, input) => {
        analytics().track("onboarding_completed", {
          cyrillic: input.cyrillic,
          daily_goal: input.dailyGoal,
          motivation: input.motivation ?? null,
          pledged: input.commitDays !== undefined,
          reminder: false,
          starting_point: input.startingPoint,
        });
        firstRound(profile);
      },
    })
  );
  const skip = useMutation(
    orpc.profile.skipOnboarding.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: (profile) => {
        analytics().track("onboarding_skipped");
        firstRound({ ...profile, cyrillic: null });
      },
    })
  );

  const current = STEPS[step] ?? STEPS[0];
  const canContinue =
    (step === 0 && cyrillic) || (step === 1 && starting) || step === 2;
  const busy = onboard.isPending || skip.isPending;

  const next = () => {
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      return;
    }
    if (cyrillic && starting) {
      onboard.mutate({
        cyrillic,
        dailyGoal: Number(goal),
        startingPoint: starting,
        timeZone: timeZone(),
      });
    }
  };

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col px-4 pt-3 pb-8">
      <header className="flex items-center justify-between py-2">
        <Wordmark />
        <Button
          disabled={busy}
          onClick={() => skip.mutate({ timeZone: timeZone() })}
          size="sm"
          variant="ghost"
        >
          Skip
        </Button>
      </header>
      <main className="flex flex-1 flex-col gap-8 pt-10">
        <div className="grid gap-2">
          <p className="text-muted-foreground text-sm">
            {step + 1} of {STEPS.length}
          </p>
          <h1 className="font-headword text-[34px]/[40px] font-medium tracking-[-0.01em]">
            {current.title}
          </h1>
          <p className="text-muted-foreground">{current.hint}</p>
        </div>
        {step === 0 ? (
          <OptionGroup
            legend={current.title}
            onChange={setCyrillic}
            options={CYRILLIC}
            value={cyrillic}
          />
        ) : null}
        {step === 1 ? (
          <OptionGroup
            legend={current.title}
            onChange={setStarting}
            options={STARTING}
            value={starting}
          />
        ) : null}
        {step === 2 ? (
          <OptionGroup
            legend={current.title}
            onChange={setGoal}
            options={GOALS}
            value={goal}
          />
        ) : null}
        <div className="mt-auto grid grid-cols-[auto_1fr] gap-3">
          {step > 0 ? (
            <Button
              disabled={busy}
              onClick={() => setStep(step - 1)}
              size="xl"
              variant="ghost"
            >
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button disabled={!canContinue || busy} onClick={next} size="xl">
            {step === STEPS.length - 1 ? "Start my first round" : "Continue"}
          </Button>
        </div>
      </main>
    </div>
  );
}
