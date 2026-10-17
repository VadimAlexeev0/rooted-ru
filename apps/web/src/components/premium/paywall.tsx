import type { PaywallSource } from "@rooted-ru/analytics";
import {
  PLANS,
  PREMIUM_FEATURES,
  TRIAL_DAYS,
  subscribeTerms,
  trialTerms,
} from "@rooted-ru/client/billing/plans";
import type { PlanId } from "@rooted-ru/client/billing/plans";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Ear, LayoutGrid, Leaf, Shuffle, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { startCheckout } from "@/lib/billing";
import { orpc } from "@/utils/orpc";

const FEATURE_ICONS: Record<
  (typeof PREMIUM_FEATURES)[number]["key"],
  LucideIcon
> = {
  free: Leaf,
  practice: Shuffle,
  sets: LayoutGrid,
  typing: Ear,
};

const FAN = [
  { rotate: -11, scale: 0.9, word: "еда́", x: -100, y: 18 },
  { rotate: 11, scale: 0.9, word: "дом", x: 100, y: 18 },
  { rotate: 0, scale: 1, word: "семья́", x: 0, y: 0 },
] as const;

/** Three words fanned like a hand dealt from the deck. */
function Fan() {
  return (
    <div aria-hidden className="relative grid h-44 place-items-center">
      {FAN.map((card, index) => (
        <div
          className="animate-in fade-in slide-in-from-bottom-4 fill-mode-both absolute duration-500"
          key={card.word}
          style={{ animationDelay: `${80 + index * 90}ms` }}
        >
          <div
            className="bg-card grid h-[150px] w-[132px] place-items-center rounded-[20px] shadow-[0_8px_22px_rgba(28,33,29,0.12)]"
            style={{
              transform: `translate(${card.x}px, ${card.y}px) rotate(${card.rotate}deg) scale(${card.scale})`,
            }}
          >
            <Stressed
              className="font-headword text-[26px]/[37px]"
              text={card.word}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function PlanOption({
  checked,
  id,
  onSelect,
}: {
  id: PlanId;
  checked: boolean;
  onSelect: () => void;
}) {
  const plan = PLANS[id];
  const name = id === "yearly" ? "Yearly" : "Monthly";
  return (
    <label
      className={cn(
        "bg-card has-focus-visible:ring-ring/50 flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 has-focus-visible:ring-2",
        checked ? "border-primary" : "border-transparent"
      )}
    >
      <input
        checked={checked}
        className="sr-only"
        name="plan"
        onChange={onSelect}
        type="radio"
        value={id}
      />
      <span
        aria-hidden
        className={cn(
          "grid size-[22px] place-items-center rounded-full border-2",
          checked ? "border-primary" : "border-foreground/20"
        )}
      >
        {checked ? <span className="bg-primary size-3 rounded-full" /> : null}
      </span>
      <span className="grid flex-1 gap-0.5">
        <span className="flex items-center gap-2 text-[17px] font-semibold">
          {name}
          {plan.badge ? (
            <span className="bg-primary text-primary-foreground rounded-full px-2 py-0.5 text-[11px]">
              {plan.badge}
            </span>
          ) : null}
        </span>
        {plan.perMonth ? (
          <span className="text-muted-foreground text-sm">
            {plan.perMonth} a month
          </span>
        ) : null}
      </span>
      <span className="text-[17px] font-semibold">
        {plan.price}
        <span className="text-muted-foreground text-sm font-normal">
          /{plan.period === "year" ? "yr" : "mo"}
        </span>
      </span>
    </label>
  );
}

/**
 * Rooted Premium (product spec §8). Shown at the end of onboarding and after
 * the first round, with equal weight; always closable. The free core stays
 * free, and the page says so.
 */
export function Paywall({
  from,
  onClose,
}: {
  from: PaywallSource;
  onClose: () => void;
}) {
  const [plan, setPlan] = useState<PlanId>("yearly");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const { data: status } = useQuery(orpc.billing.status.queryOptions());
  // A learner who had Premium before (any store) subscribes without a trial.
  const trial = status?.trialAvailable !== false;

  useEffect(() => {
    analytics().track("paywall_viewed", { from });
  }, [from]);

  const start = async () => {
    analytics().track("trial_requested", { from, plan });
    if (!status?.checkout) {
      toast("Premium opens soon", {
        description: "We’ll let you know the moment it’s ready.",
      });
      onClose();
      return;
    }
    // Premium belongs to an account, so it follows the learner to every
    // device. A guest's progress moves across when they create one.
    if (session?.user.isAnonymous) {
      toast("Create an account first", {
        description: "Premium stays with your account on every device.",
      });
      navigate({ search: { mode: "signup" }, to: "/login" });
      return;
    }
    setBusy(true);
    const refusal = await startCheckout(plan);
    if (refusal) {
      setBusy(false);
      toast.error(refusal);
    }
  };

  return (
    <div className="mx-auto grid min-h-svh max-w-md content-start gap-7 px-5 pt-4 pb-8">
      <button
        aria-label="Not now"
        className="bg-foreground/[0.07] hover:bg-foreground/10 focus-visible:ring-ring/50 grid size-9 place-items-center rounded-full outline-none focus-visible:ring-2"
        onClick={() => {
          analytics().track("paywall_dismissed", { from });
          onClose();
        }}
        type="button"
      >
        <X aria-hidden className="size-[18px]" strokeWidth={2.25} />
      </button>
      <Fan />
      <header className="grid gap-2 px-1">
        <p className="text-primary text-[13px] font-semibold tracking-[0.03em] uppercase">
          Rooted Premium
        </p>
        <h1 className="font-headword text-[32px]/[45px] font-semibold tracking-[-0.01em]">
          Go further with every word
        </h1>
      </header>
      <ul className="grid gap-4 px-1">
        {PREMIUM_FEATURES.map((feature) => {
          const Glyph = FEATURE_ICONS[feature.key];
          return (
            <li className="flex gap-3.5" key={feature.key}>
              <span className="bg-primary/12 text-primary grid size-10 shrink-0 place-items-center rounded-full">
                <Glyph aria-hidden className="size-5" strokeWidth={1.75} />
              </span>
              <span className="grid gap-0.5">
                <span className="flex items-center gap-2 font-semibold">
                  {feature.title}
                  {"soon" in feature ? (
                    <span className="text-muted-foreground bg-foreground/[0.07] rounded-full px-2 py-0.5 text-[11px] font-medium">
                      Soon
                    </span>
                  ) : null}
                </span>
                <span className="text-muted-foreground text-sm/5">
                  {feature.detail}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <fieldset className="grid gap-2.5">
        <legend className="sr-only">Plan</legend>
        {(["yearly", "monthly"] as const).map((id) => (
          <PlanOption
            checked={plan === id}
            id={id}
            key={id}
            onSelect={() => setPlan(id)}
          />
        ))}
      </fieldset>
      <div className="grid gap-3">
        <Button
          className="h-14 rounded-2xl text-[17px] font-semibold"
          disabled={busy}
          onClick={start}
        >
          {trial ? `Start ${TRIAL_DAYS}-day free trial` : "Subscribe"}
        </Button>
        <p className="text-muted-foreground text-center text-xs/[17px]">
          {trial ? trialTerms(plan) : subscribeTerms(plan)}
        </p>
      </div>
    </div>
  );
}
