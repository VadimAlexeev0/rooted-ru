import { forgetOffline } from "@rooted-ru/client/offline/store";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "heroui-native";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { BigButton } from "@/components/ui/big-button";
import { Screen } from "@/components/ui/screen";
import { authClient } from "@/lib/auth-client";
import { offlineStore } from "@/lib/offline";
import { orpc } from "@/utils/orpc";

const CONFIRM = "DELETE";

/** Typing DELETE confirms; learning data is deleted too (spec §7.8). */
export default function DeleteAccount() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [typed, setTyped] = useState("");
  const remove = useMutation(
    orpc.profile.deleteAccount.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: async () => {
        await forgetOffline(offlineStore);
        await authClient.signOut().catch(() => null);
        queryClient.clear();
      },
    })
  );
  const ready = typed.trim().toUpperCase() === CONFIRM;
  return (
    <Screen back title="Delete account">
      <Text className="text-foreground -mt-2 font-sans text-[17px] leading-[24px]">
        This deletes your account and everything you’ve learned here: words,
        reviews, streaks and your pledge. It can’t be undone.
      </Text>
      <View className="gap-2">
        <Text className="text-muted-foreground font-sans-semibold px-1 text-[13px]">
          Type {CONFIRM} to confirm
        </Text>
        <TextInput
          accessibilityLabel={`Type ${CONFIRM} to confirm`}
          autoCapitalize="characters"
          autoCorrect={false}
          className="bg-card text-foreground border-border font-sans-semibold h-[52px] rounded-[14px] border px-4 text-[17px] tracking-[2px]"
          onChangeText={setTyped}
          returnKeyType="done"
          value={typed}
        />
      </View>
      <BigButton
        isDisabled={!ready || remove.isPending}
        isLoading={remove.isPending}
        label="Delete my account"
        onPress={() => remove.mutate({ confirm: CONFIRM })}
        variant="forgot"
      />
    </Screen>
  );
}
