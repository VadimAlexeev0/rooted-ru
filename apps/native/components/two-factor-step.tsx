import { Input, Label, TextField, useToast } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { BigButton } from "@/components/ui/big-button";
import { authClient } from "@/lib/auth-client";
import { queryClient } from "@/utils/orpc";

/**
 * The second sign-in step for accounts with two-factor sign-in on (admins):
 * a code from the authenticator app, or one of the backup codes.
 */
function TwoFactorStep({ onBack }: { onBack: () => void }) {
  const { toast } = useToast();
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code });
    setBusy(false);
    if (error) {
      toast.show({
        label: error.message ?? "That code didn’t match",
        variant: "danger",
      });
      return;
    }
    void queryClient.invalidateQueries();
  }

  return (
    <View className="gap-3">
      <Text className="text-foreground font-sans text-[17px] leading-[24px]">
        {backup
          ? "Enter one of the backup codes you saved when you set up two-factor sign-in."
          : "Enter the six-digit code from your authenticator app."}
      </Text>
      <TextField>
        <Label>{backup ? "Backup code" : "Code"}</Label>
        <Input
          autoCapitalize="none"
          autoComplete="one-time-code"
          autoFocus
          className="h-12 rounded-[14px]"
          keyboardType={backup ? "default" : "number-pad"}
          onChangeText={(text) => setCode(text.trim())}
          onSubmitEditing={submit}
          returnKeyType="go"
          textContentType="oneTimeCode"
          value={code}
        />
      </TextField>
      <BigButton
        className="mt-2"
        isDisabled={code.length === 0}
        isLoading={busy}
        label="Sign in"
        onPress={submit}
      />
      <Pressable
        accessibilityRole="button"
        className="py-2"
        onPress={() => {
          setBackup(!backup);
          setCode("");
        }}
      >
        <Text className="text-primary font-sans-medium text-center text-[15px]">
          {backup ? "Use your authenticator app" : "Use a backup code"}
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" className="py-2" onPress={onBack}>
        <Text className="text-primary font-sans-medium text-center text-[15px]">
          Back
        </Text>
      </Pressable>
    </View>
  );
}

export { TwoFactorStep };
