import { premiumLocked } from "@rooted-ru/client/billing/gate";
import { MODE_COPY, MODE_ORDER } from "@rooted-ru/client/practice/modes";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { cn, PressableFeedback, Skeleton } from "heroui-native";
import { Lock } from "lucide-react-native";
import { Text, View } from "react-native";

import { Stressed } from "@/components/stressed";
import { Icon } from "@/components/ui/icon";
import { Screen } from "@/components/ui/screen";
import { orpc } from "@/utils/orpc";

/**
 * Every practice game (docs/practice-modes.md). A game opens once the
 * learner has studied enough for it; practice never touches the schedule.
 */
export default function PracticeHub() {
  const { data } = useQuery(orpc.practice.modes.queryOptions());
  const { data: billing } = useQuery(orpc.billing.status.queryOptions());
  const locked = premiumLocked(billing);
  const available = new Map(data?.map((each) => [each.mode, each.available]));
  return (
    <Screen back className="gap-3" title="Practice">
      <Text className="text-muted-foreground -mt-2 mb-3 font-sans text-[17px] leading-[24px]">
        Short games built from the words you’ve studied. They don’t change when
        words come back for review.
      </Text>
      {MODE_ORDER.map((mode) => {
        const copy = MODE_COPY[mode];
        if (!data) {
          return <Skeleton className="h-[120px] rounded-[20px]" key={mode} />;
        }
        const ready = available.get(mode) !== false || locked;
        return (
          <PressableFeedback
            accessibilityLabel={`${copy.title}${locked ? ", Premium" : ""}`}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready }}
            className={cn(
              "bg-card gap-3 rounded-[20px] p-4",
              !ready && "opacity-55"
            )}
            isDisabled={!ready}
            key={mode}
            onPress={() =>
              router.push({ params: { mode }, pathname: "/practice/[mode]" })
            }
          >
            <Stressed
              className="font-headword text-primary text-[24px] leading-[34px]"
              numberOfLines={1}
              text={copy.sample}
            />
            <View className="gap-0.5">
              <View className="flex-row items-center gap-2">
                <Text className="text-foreground font-sans-semibold text-[17px]">
                  {copy.title}
                </Text>
                {locked ? (
                  <View className="bg-foreground/6 flex-row items-center gap-1 rounded-full px-2 py-0.5">
                    <Icon
                      colorClassName="accent-muted-foreground"
                      icon={Lock}
                      size={12}
                      strokeWidth={2.25}
                    />
                    <Text className="text-muted-foreground font-sans-semibold text-[12px]">
                      Premium
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text className="text-muted-foreground font-sans text-[15px] leading-[20px]">
                {available.get(mode) === false ? copy.needs : copy.blurb}
              </Text>
            </View>
          </PressableFeedback>
        );
      })}
    </Screen>
  );
}
