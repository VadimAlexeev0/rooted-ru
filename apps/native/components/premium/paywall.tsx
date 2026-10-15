import type { PaywallSource } from "@rooted-ru/analytics";
import {
  PLANS,
  PREMIUM_FEATURES,
  TRIAL_DAYS,
  trialTerms,
} from "@rooted-ru/client/billing/plans";
import type { PlanId } from "@rooted-ru/client/billing/plans";
import { cn, useToast } from "heroui-native";
import { Ear, LayoutGrid, Leaf, Shuffle, X } from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { analytics } from "@/lib/analytics";
import { requestTrial, restorePurchases } from "@/lib/billing";
import { haptic } from "@/lib/haptics";

const FEATURE_ICONS: Record<
  (typeof PREMIUM_FEATURES)[number]["key"],
  LucideIcon
> = {
  free: Leaf,
  practice: Shuffle,
  sets: LayoutGrid,
  typing: Ear,
};

/** Three words fanned like a hand dealt from the deck. */
function Fan() {
  const cards = [
    { rotate: "-11deg", scale: 0.9, word: "еда́", x: -100, y: 18 },
    { rotate: "11deg", scale: 0.9, word: "дом", x: 100, y: 18 },
    { rotate: "0deg", scale: 1, word: "семья́", x: 0, y: 0 },
  ];
  return (
    <View aria-hidden className="h-[176px] items-center justify-center">
      {cards.map((card, index) => (
        // The entrance lives on a wrapper: an entering animation replaces
        // the transform of the view it runs on.
        <Animated.View
          className="absolute"
          entering={FadeInDown.delay(80 + index * 90)
            .springify()
            .damping(15)}
          key={card.word}
        >
          <View
            className="bg-card h-[150px] w-[132px] items-center justify-center rounded-[20px]"
            style={{
              boxShadow: "0 8px 22px rgba(28,33,29,0.12)",
              transform: [
                { translateX: card.x },
                { translateY: card.y },
                { rotate: card.rotate },
                { scale: card.scale },
              ],
            }}
          >
            <Stressed
              className="font-headword text-[26px] leading-[37px]"
              text={card.word}
            />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

function PlanOption({
  checked,
  id,
  onPress,
}: {
  id: PlanId;
  checked: boolean;
  onPress: () => void;
}) {
  const plan = PLANS[id];
  return (
    <Pressable
      accessibilityLabel={`${id === "yearly" ? "Yearly" : "Monthly"}, ${plan.price} a ${plan.period}`}
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      className={cn(
        "bg-card min-h-[64px] flex-row items-center gap-3 rounded-[16px] border-2 px-4 py-3",
        checked ? "border-primary" : "border-transparent"
      )}
      onPress={onPress}
    >
      <View
        className={cn(
          "size-[22px] items-center justify-center rounded-full border-2",
          checked ? "border-primary" : "border-foreground/20"
        )}
      >
        {checked ? <View className="bg-primary size-3 rounded-full" /> : null}
      </View>
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          <Text className="text-foreground font-sans-semibold text-[17px]">
            {id === "yearly" ? "Yearly" : "Monthly"}
          </Text>
          {plan.badge ? (
            <View className="bg-primary rounded-full px-2 py-0.5">
              <Text className="text-primary-foreground font-sans-semibold text-[11px]">
                {plan.badge}
              </Text>
            </View>
          ) : null}
        </View>
        {plan.perMonth ? (
          <Text className="text-muted-foreground font-sans text-[14px]">
            {plan.perMonth} a month
          </Text>
        ) : null}
      </View>
      <Text className="text-foreground font-sans-semibold text-[17px]">
        {plan.price}
        <Text className="text-muted-foreground font-sans text-[14px]">
          /{plan.period === "year" ? "yr" : "mo"}
        </Text>
      </Text>
    </Pressable>
  );
}

/**
 * Rooted Premium (product spec §8). Shown at the end of onboarding and after
 * the first round, with equal weight; always closable. The free core stays
 * free, and the screen says so.
 */
export function Paywall({
  from,
  onClose,
}: {
  from: PaywallSource;
  /** Called after "Not now", or once the trial request is handled. */
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const [plan, setPlan] = useState<PlanId>("yearly");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    analytics.track("paywall_viewed", { from });
  }, [from]);

  const start = async () => {
    setBusy(true);
    analytics.track("trial_requested", { from, plan });
    const result = await requestTrial(plan);
    setBusy(false);
    if (result === "started") {
      haptic.success();
      onClose();
      return;
    }
    if (result === "unavailable") {
      toast.show({
        description: "We’ll let you know the moment it’s ready.",
        label: "Premium opens soon",
        variant: "default",
      });
      onClose();
    }
  };

  return (
    <View className="bg-background flex-1">
      <ScrollView
        contentContainerStyle={{
          paddingBottom: 24,
          paddingTop: insets.top + 56,
        }}
      >
        <Fan />
        <View className="gap-2 px-6 pt-6">
          <Text className="text-primary font-sans-semibold text-[13px] tracking-[0.4px] uppercase">
            Rooted Premium
          </Text>
          <Text
            accessibilityRole="header"
            className="text-foreground font-headword-semibold text-[32px] leading-[45px] tracking-[-0.4px]"
          >
            Go further with every word
          </Text>
        </View>
        <View className="gap-4 px-6 pt-6">
          {PREMIUM_FEATURES.map((feature) => (
            <View className="flex-row gap-3.5" key={feature.key}>
              <View className="bg-primary/12 size-10 items-center justify-center rounded-full">
                <Icon
                  colorClassName="accent-primary"
                  icon={FEATURE_ICONS[feature.key]}
                  size={20}
                />
              </View>
              <View className="flex-1 gap-0.5">
                <View className="flex-row items-center gap-2">
                  <Text className="text-foreground font-sans-semibold text-[16px]">
                    {feature.title}
                  </Text>
                  {"soon" in feature ? (
                    <Text className="text-muted-foreground bg-foreground/7 font-sans-medium overflow-hidden rounded-full px-2 py-0.5 text-[11px]">
                      Soon
                    </Text>
                  ) : null}
                </View>
                <Text className="text-muted-foreground font-sans text-[14px] leading-[20px]">
                  {feature.detail}
                </Text>
              </View>
            </View>
          ))}
        </View>
        <View
          accessibilityLabel="Plan"
          accessibilityRole="radiogroup"
          className="gap-2.5 px-5 pt-7"
        >
          {(["yearly", "monthly"] as const).map((id) => (
            <PlanOption
              checked={plan === id}
              id={id}
              key={id}
              onPress={() => {
                haptic.select();
                setPlan(id);
              }}
            />
          ))}
        </View>
      </ScrollView>

      <View
        className="bg-background border-border gap-3 border-t px-5 pt-4"
        style={{ borderTopWidth: 0.5, paddingBottom: insets.bottom + 12 }}
      >
        <BigButton
          isLoading={busy}
          label={`Start ${TRIAL_DAYS}-day free trial`}
          onPress={start}
        />
        <Text className="text-muted-foreground text-center font-sans text-[12px] leading-[17px]">
          {trialTerms(plan)}
        </Text>
        <Pressable
          accessibilityRole="button"
          className="items-center py-1"
          hitSlop={8}
          onPress={async () => {
            const restored = await restorePurchases();
            toast.show({
              label:
                restored === "restored"
                  ? "Purchase restored"
                  : "No purchase to restore",
            });
          }}
        >
          <Text className="text-muted-foreground font-sans-medium text-[13px]">
            Restore purchase
          </Text>
        </Pressable>
      </View>

      <View
        className="absolute left-4"
        pointerEvents="box-none"
        style={{ top: insets.top + 8 }}
      >
        <IconButton
          icon={X}
          label="Not now"
          onPress={() => {
            analytics.track("paywall_dismissed", { from });
            onClose();
          }}
        />
      </View>
    </View>
  );
}
