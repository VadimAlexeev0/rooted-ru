import { isPremiumRequired } from "@rooted-ru/client/billing/gate";
import { isNotFound } from "@rooted-ru/client/online";
import { levelsIn } from "@rooted-ru/client/words/enrichment";
import type { CefrLevel } from "@rooted-ru/client/words/enrichment";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Skeleton, useToast } from "heroui-native";
import { Plus } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { LoadNotice } from "@/components/load-notice";
import { BigButton } from "@/components/ui/big-button";
import { Screen } from "@/components/ui/screen";
import { Segmented } from "@/components/ui/segmented";
import { WordList } from "@/components/word-row";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

/** An Explore set: its words with stage dots and "Add set to study". */
export default function SetScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const query = useQuery({
    ...orpc.collections.get.queryOptions({ input: { slug } }),
    // A locked set stays locked; asking again won't help.
    retry: (count, error) => !isPremiumRequired(error) && count < 3,
  });
  const study = useMutation(
    orpc.collections.study.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: async ({ queued }, input) => {
        analytics.track("set_queued", { queued, set: input.slug });
        toast.show({
          label:
            queued === 1
              ? "1 word will come next in your rounds"
              : `${queued} words will come next in your rounds`,
          variant: "success",
        });
        await queryClient.invalidateQueries();
      },
    })
  );
  const [level, setLevel] = useState<CefrLevel | "all">("all");
  const set = query.data;
  const levels = levelsIn(set?.words ?? []);
  // A level filter (display only) narrows the list and what "Add" queues.
  const words =
    set?.words.filter((w) => level === "all" || w.cefr === level) ?? [];
  const fresh = words.filter((w) => w.stage === "new" && !w.queued);

  if (isPremiumRequired(query.error)) {
    return (
      <Screen back title="Premium">
        <View className="gap-5">
          <Text className="text-foreground font-sans-semibold text-[20px]">
            This set is part of Premium
          </Text>
          <Text className="text-muted-foreground font-sans text-[17px] leading-[24px]">
            Free includes six starter sets. Premium opens all the rest.
          </Text>
          <BigButton
            label="See Premium"
            onPress={() =>
              router.push({ params: { from: "sets" }, pathname: "/premium" })
            }
          />
        </View>
      </Screen>
    );
  }
  if (query.isError && !isNotFound(query.error)) {
    return (
      <Screen back>
        <LoadNotice query={query} />
      </Screen>
    );
  }
  if (query.isError) {
    return (
      <Screen back title="Not found">
        <Text className="text-muted-foreground font-sans text-[17px]">
          We couldn’t find that set.
        </Text>
      </Screen>
    );
  }
  if (!set) {
    return (
      <Screen back>
        <Skeleton className="h-64 w-full rounded-[16px]" />
      </Screen>
    );
  }

  return (
    <Screen
      back
      eyebrow={`${set.kind === "situation" ? "Situation" : "Theme"} · ${set.words.length} words`}
      title={set.title}
    >
      {set.description ? (
        <Text className="text-muted-foreground -mt-2 font-sans text-[17px] leading-[24px]">
          {set.description}
        </Text>
      ) : null}
      <View className="gap-2">
        <BigButton
          icon={Plus}
          isDisabled={fresh.length === 0 || study.isPending}
          label="Add set to study"
          onPress={() =>
            study.mutate(level === "all" ? { slug } : { levels: [level], slug })
          }
        />
        <Text className="text-muted-foreground px-1 font-sans text-[13px] leading-[18px]">
          {fresh.length === 0
            ? "Every word here is studied or in your next rounds."
            : `${fresh.length} new ${fresh.length === 1 ? "word comes" : "words come"} first in your next rounds, in this order.`}
        </Text>
      </View>
      {levels.length > 1 ? (
        <Segmented
          label="Level"
          onChange={setLevel}
          options={[
            { label: "All", value: "all" as const },
            ...levels.map((value) => ({ label: value, value })),
          ]}
          value={level}
        />
      ) : null}
      <WordList words={words} />
    </Screen>
  );
}
