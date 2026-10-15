import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Button, Skeleton, useToast } from "heroui-native";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { WordList } from "@/components/word-row";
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
      onSuccess: async ({ queued }) => {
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
      <View className="gap-6 px-4 pt-2 pb-12">
        {query.isPending ? (
          <Skeleton className="h-64 w-full rounded-lg" />
        ) : null}
        {query.isError ? (
          <Text className="text-foreground font-sans text-lg">
            We couldn’t find that set.
          </Text>
        ) : null}
        {set ? (
          <>
            <View className="gap-2">
              <Text className="text-muted-foreground font-sans-medium text-xs tracking-wide uppercase">
                {set.kind === "situation" ? "Situation" : "Theme"} ·{" "}
                {set.words.length} words
              </Text>
              <Text
                accessibilityRole="header"
                className="font-headword text-foreground text-[32px] leading-[38px]"
              >
                {set.title}
              </Text>
              {set.description ? (
                <Text className="text-muted-foreground font-sans text-base">
                  {set.description}
                </Text>
              ) : null}
            </View>
            <View className="gap-2">
              <Button
                isDisabled={fresh.length === 0 || study.isPending}
                onPress={() => study.mutate({ slug })}
                size="lg"
              >
                <Button.Label>Add set to study</Button.Label>
              </Button>
              <Text className="text-muted-foreground font-sans text-sm">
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
