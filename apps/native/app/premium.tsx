import type { PaywallSource } from "@rooted-ru/analytics";
import { router, useLocalSearchParams } from "expo-router";

import { Paywall } from "@/components/premium/paywall";

const SOURCES: readonly PaywallSource[] = [
  "onboarding",
  "first_round",
  "settings",
  "practice",
  "sets",
  "cards",
];

/** Rooted Premium as a modal: after the first round, or from Settings. */
export default function Premium() {
  const params = useLocalSearchParams<{ from?: string }>();
  const from = SOURCES.find((source) => source === params.from) ?? "settings";
  return (
    <Paywall
      from={from}
      onClose={() =>
        router.canGoBack() ? router.back() : router.replace("/today")
      }
    />
  );
}
