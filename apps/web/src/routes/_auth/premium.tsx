import type { PaywallSource } from "@rooted-ru/analytics";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";

import { PremiumActive, PremiumConfirming } from "@/components/premium/active";
import { Paywall } from "@/components/premium/paywall";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/premium")({
  component: Premium,
  validateSearch: z.object({
    checkout: z.literal("done").optional(),
    from: z.string().optional(),
  }),
});

const SOURCES: readonly PaywallSource[] = [
  "onboarding",
  "first_round",
  "settings",
  "practice",
  "sets",
  "cards",
];

/** How often, and how long, to check for Premium after Stripe Checkout. */
const CONFIRM_POLL_MS = 2000;
const CONFIRM_SLOW_MS = 20_000;

/**
 * Rooted Premium: the paywall (after onboarding, the first round, or from
 * Settings), or, with Premium, where it's billed and how to manage it.
 */
function Premium() {
  const search = Route.useSearch();
  const from = SOURCES.find((source) => source === search.from) ?? "settings";
  const navigate = useNavigate();
  const confirming = search.checkout === "done";
  const { data: status, isPending } = useQuery({
    ...orpc.billing.status.queryOptions(),
    refetchInterval: (query) =>
      confirming && !query.state.data?.premium ? CONFIRM_POLL_MS : false,
  });
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!confirming) {
      return;
    }
    const timer = setTimeout(() => setSlow(true), CONFIRM_SLOW_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  const toToday = () => navigate({ replace: true, to: "/today" });
  if (isPending) {
    return null;
  }
  if (status?.premium) {
    return <PremiumActive onDone={toToday} state={status} />;
  }
  if (confirming) {
    return <PremiumConfirming slow={slow} />;
  }
  return <Paywall from={from} onClose={toToday} />;
}
