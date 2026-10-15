import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Skeleton, useToast } from "heroui-native";
import { Plus } from "lucide-react-native";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { SetIcon } from "@/components/set-icon";
import { BigButton } from "@/components/ui/big-button";
import { WordList } from "@/components/word-row";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

/** An Explore set: its words with stage dots and "Add set to study". */
export default function SetScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const query = useQuery(
    orpc.collections.get.queryOptions({ input: { slug } })
  );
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
  const set = query.data;
  const fresh = set?.words.filter((w) => w.stage === "new" && !w.queued) ?? [];

  return (
    <Container>
      <Stack.Screen options={{ title: "" }} />
      <View className="gap-6 px-5 pt-2 pb-12">
        {query.isPending ? (
          <Skeleton className="h-64 w-full rounded-[16px]" />
        ) : null}
        {query.isError ? (
          <Text className="text-foreground font-sans text-lg">
            We couldn’t find that set.
          </Text>
        ) : null}
        {set ? (
          <>
            <View className="gap-3">
              <SetIcon slug={set.slug} />
              <View className="gap-0.5">
                <Text
                  accessibilityRole="header"
                  className="font-sans-semibold text-foreground text-[32px] leading-[40px] tracking-tight"
                >
                  {set.title}
                </Text>
                <Text className="text-muted-foreground font-sans-medium text-sm">
                  {set.kind === "situation" ? "Situation" : "Theme"} ·{" "}
                  {set.words.length} words
                </Text>
              </View>
              {set.description ? (
                <Text className="text-muted-foreground font-sans text-base">
                  {set.description}
                </Text>
              ) : null}
            </View>
            <View className="gap-2">
              <BigButton
                icon={Plus}
                isDisabled={fresh.length === 0 || study.isPending}
                label="Add set to study"
                onPress={() => study.mutate({ slug })}
              />
              <Text className="text-muted-foreground px-1 font-sans text-[13px] leading-[19px]">
                {fresh.length === 0
                  ? "Every word here is studied or queued."
                  : `${fresh.length} new ${fresh.length === 1 ? "word comes" : "words come"} first in your next rounds, in this order.`}
              </Text>
            </View>
            <WordList words={set.words} />
          </>
        ) : null}
      </View>
    </Container>
  );
}
