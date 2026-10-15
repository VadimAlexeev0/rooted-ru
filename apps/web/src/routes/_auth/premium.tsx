import type { PaywallSource } from "@rooted-ru/analytics";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";

import { Paywall } from "@/components/premium/paywall";

export const Route = createFileRoute("/_auth/premium")({
  component: Premium,
  validateSearch: z.object({ from: z.string().optional() }),
});

const SOURCES: readonly PaywallSource[] = [
  "onboarding",
  "first_round",
  "settings",
];

/** Rooted Premium: after onboarding, the first round, or from Settings. */
function Premium() {
  const search = Route.useSearch();
  const from = SOURCES.find((source) => source === search.from) ?? "settings";
  const navigate = useNavigate();
  return (
    <Paywall
      from={from}
      onClose={() => navigate({ replace: true, to: "/today" })}
    />
  );
}
