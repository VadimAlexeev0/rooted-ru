import { billedThrough, premiumLabel } from "@rooted-ru/client/billing/plans";
import type { PremiumState } from "@rooted-ru/client/billing/plans";
import { Button } from "@rooted-ru/ui/components/button";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { openBillingPortal } from "@/lib/billing";

/** How the learner manages Premium, by where it was bought. */
function Manage({ source }: { source: string | null }) {
  const [busy, setBusy] = useState(false);
  if (source === "stripe") {
    return (
      <Button
        className="h-14 rounded-2xl text-[17px] font-semibold"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const refusal = await openBillingPortal();
          if (refusal) {
            setBusy(false);
            toast.error(refusal);
          }
        }}
        variant="secondary"
      >
        Manage subscription
      </Button>
    );
  }
  if (source === "revenuecat") {
    return (
      <p className="text-muted-foreground text-center text-sm/5">
        Change or cancel it in your phone’s subscription settings.
      </p>
    );
  }
  return null;
}

/** Rooted Premium is on: what it is, where it's billed, how to manage it. */
export function PremiumActive({
  onDone,
  state,
}: {
  onDone: () => void;
  state: PremiumState;
}) {
  const billing = billedThrough(state);
  return (
    <div className="mx-auto grid min-h-svh max-w-md content-center gap-7 px-5 py-8">
      <div className="grid justify-items-center gap-5 text-center">
        <span className="bg-primary text-primary-foreground grid size-14 place-items-center rounded-2xl">
          <Sparkles aria-hidden className="size-7" strokeWidth={1.75} />
        </span>
        <header className="grid gap-2">
          <p className="text-primary text-[13px] font-semibold tracking-[0.03em] uppercase">
            Rooted Premium
          </p>
          <h1 className="font-headword text-[32px]/[45px] font-semibold tracking-[-0.01em]">
            {state.trial ? "Your trial is on" : "Premium is on"}
          </h1>
          <p className="text-muted-foreground text-[17px]/[26px]">
            {premiumLabel(state)}
            {billing ? (
              <>
                <br />
                {billing}
              </>
            ) : null}
          </p>
        </header>
      </div>
      <div className="grid gap-3">
        <Button
          className="h-14 rounded-2xl text-[17px] font-semibold"
          onClick={onDone}
        >
          Back to today
        </Button>
        <Manage source={state.source} />
      </div>
    </div>
  );
}

/** After Stripe Checkout: waits for the webhook to turn Premium on. */
export function PremiumConfirming({ slow }: { slow: boolean }) {
  return (
    <div
      aria-live="polite"
      className="mx-auto grid min-h-svh max-w-md content-center justify-items-center gap-4 px-5 py-8 text-center"
    >
      <span className="border-primary/30 border-t-primary size-10 animate-spin rounded-full border-[3px] motion-reduce:animate-none" />
      <h1 className="font-headword text-[26px]/[36px] font-semibold">
        Turning on Premium
      </h1>
      <p className="text-muted-foreground text-[17px]/[26px]">
        {slow
          ? "Stripe is still confirming. Premium turns on by itself in a moment; you can keep studying."
          : "Thanks. Stripe is confirming your subscription."}
      </p>
    </div>
  );
}
