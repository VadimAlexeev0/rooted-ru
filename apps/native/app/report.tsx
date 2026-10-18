import { REPORT_REASONS } from "@rooted-ru/client/words/report";
import type { ReportReason } from "@rooted-ru/client/words/report";
import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useToast } from "heroui-native";
import { Check } from "lucide-react-native";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { haptic } from "@/lib/haptics";
import { orpc } from "@/utils/orpc";

/** "Report a problem" with a word (spec §7.5), for the editors' queue. */
export default function Report() {
  const { lemma, wordId } = useLocalSearchParams<{
    wordId: string;
    lemma?: string;
  }>();
  const { toast } = useToast();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const report = useMutation(
    orpc.words.report.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: () => {
        haptic.success();
        toast.show({
          label: "Thanks. An editor will take a look.",
          variant: "success",
        });
        router.back();
      },
    })
  );
  const plain = lemma?.replaceAll("́", "");
  // A link from outside the app could carry anything here.
  const id = Number(wordId);
  if (!(Number.isInteger(id) && id > 0)) {
    return (
      <Screen back title="Report a problem">
        <Text className="text-muted-foreground font-sans text-[17px] leading-[24px]">
          This link doesn’t point at a word. Open the word and report it from
          there.
        </Text>
      </Screen>
    );
  }
  return (
    <Screen back className="gap-[26px]" title="Report a problem">
      <Text className="text-muted-foreground -mt-2 font-sans text-[17px] leading-[24px]">
        {plain ? `What’s wrong with ${plain}?` : "What’s wrong with this word?"}
      </Text>
      <ListGroup>
        {REPORT_REASONS.map((option) => (
          <ListRow
            accessory={
              reason === option.value ? (
                <Icon colorClassName="accent-primary" icon={Check} size={20} />
              ) : null
            }
            key={option.value}
            label={option.label}
            onPress={() => {
              haptic.select();
              setReason(option.value);
            }}
          />
        ))}
      </ListGroup>
      <View className="gap-2">
        <Text className="text-muted-foreground font-sans-semibold px-4 text-[13px]">
          Details (optional)
        </Text>
        <TextInput
          accessibilityLabel="Details"
          className="bg-card text-foreground min-h-[96px] rounded-[16px] px-4 py-3 font-sans text-[17px]"
          maxLength={1000}
          multiline
          onChangeText={setNote}
          placeholder="What should it be?"
          placeholderTextColorClassName="accent-muted-foreground"
          textAlignVertical="top"
          value={note}
        />
      </View>
      <BigButton
        isDisabled={!reason || report.isPending}
        isLoading={report.isPending}
        label="Send report"
        onPress={() => {
          if (reason) {
            report.mutate({
              note: note.trim() || undefined,
              reason,
              wordId: id,
            });
          }
        }}
      />
    </Screen>
  );
}
