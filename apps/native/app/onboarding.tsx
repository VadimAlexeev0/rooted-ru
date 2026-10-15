import type { ApiOutputs } from "@rooted-ru/client/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { cn } from "heroui-native";
import { ArrowRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Container } from "@/components/container";
import { OptionGroup } from "@/components/option-group";
import type { Option } from "@/components/option-group";
import { BigButton } from "@/components/ui/big-button";
import { analytics } from "@/lib/analytics";
import { newSessionId } from "@/lib/session-id";
import { orpc, timeZone } from "@/utils/orpc";

type ProfileView = ApiOutputs["profile"]["get"];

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
  { hint: "Russian is written in Cyrillic.", title: "Can you read Cyrillic?" },
  {
    hint: "A rough guess is fine. It sorts itself out within a round or two.",
    title: "How much Russian do you know?",
  },
  {
    hint: "You can change this any time in settings.",
    title: "How much a day?",
  },
] as const;

function firstRound(cyrillic: Cyrillic | null) {
  router.replace("/today");
  if (cyrillic === "no") {
    router.push({ params: { first: "1" }, pathname: "/alphabet" });
    return;
  }
  router.push({ params: { id: newSessionId() }, pathname: "/study" });
}

/** Three questions, then straight into a first round (product spec §7.1). */
export default function Onboarding() {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [cyrillic, setCyrillic] = useState<Cyrillic | null>(null);
  const [starting, setStarting] = useState<StartingPoint | null>(null);
  const [goal, setGoal] = useState<Goal>("1");

  // Cache the new profile first, so Today's onboarding check can't bounce
  // the learner back here while it refetches.
  const done = (profile: ProfileView, next: Cyrillic | null) => {
    queryClient.setQueryData(orpc.profile.get.queryKey(), profile);
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
    firstRound(next);
  };
  const onboard = useMutation(
    orpc.profile.onboard.mutationOptions({
      onSuccess: (profile, input) => {
        analytics.track("onboarding_completed", {
          cyrillic: input.cyrillic,
          daily_goal: input.dailyGoal,
          starting_point: input.startingPoint,
        });
        done(profile, profile.cyrillic);
      },
    })
  );
  const skip = useMutation(
    orpc.profile.skipOnboarding.mutationOptions({
      onSuccess: (profile) => {
        analytics.track("onboarding_skipped");
        done(profile, null);
      },
    })
  );
  const busy = onboard.isPending || skip.isPending;
  const current = STEPS[step] ?? STEPS[0];
  const canContinue =
    (step === 0 && cyrillic !== null) ||
    (step === 1 && starting !== null) ||
    step === 2;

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
    <Container safeTop>
      <View className="flex-1 gap-8 px-5 pb-6">
        <View className="h-11 flex-row items-center gap-4">
          <View
            accessibilityLabel={`Step ${step + 1} of ${STEPS.length}`}
            accessibilityRole="progressbar"
            className="flex-1 flex-row gap-1.5"
          >
            {STEPS.map((_, index) => (
              <View
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  index <= step ? "bg-primary" : "bg-default"
                )}
                key={index}
              />
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            hitSlop={12}
            onPress={() => skip.mutate({ timeZone: timeZone() })}
          >
            <Text className="text-muted-foreground font-sans-medium text-sm">
              Skip
            </Text>
          </Pressable>
        </View>
        <View className="gap-2">
          <Text
            accessibilityRole="header"
            className="font-headword text-foreground text-[32px] leading-[48px]"
          >
            {current.title}
          </Text>
          <Text className="text-muted-foreground font-sans text-base">
            {current.hint}
          </Text>
        </View>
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
        <View className="mt-auto flex-row gap-3">
          {step > 0 ? (
            <BigButton
              isDisabled={busy}
              label="Back"
              onPress={() => setStep(step - 1)}
              variant="secondary"
            />
          ) : null}
          <BigButton
            className="flex-1"
            isDisabled={!canContinue || busy}
            label={
              step === STEPS.length - 1 ? "Start my first round" : "Continue"
            }
            onPress={next}
            trailingIcon={ArrowRight}
          />
        </View>
      </View>
    </Container>
  );
}
