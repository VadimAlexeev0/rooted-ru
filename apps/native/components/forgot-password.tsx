import { useForm } from "@tanstack/react-form";
import { FieldError, Input, Label, TextField, useToast } from "heroui-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { z } from "zod";

import { BigButton } from "@/components/ui/big-button";
import { authClient } from "@/lib/auth-client";
import { ENV } from "@/src/env";

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Enter a valid email address"),
});

/**
 * Emails a reset link. The link opens the website, where the learner picks
 * a new password, then signs in here with it.
 */
function ForgotPassword() {
  const { toast } = useToast();
  const [sentTo, setSentTo] = useState<string | null>(null);

  const form = useForm({
    defaultValues: { email: "" },
    onSubmit: async ({ value }) => {
      const email = value.email.trim();
      await authClient.requestPasswordReset(
        {
          email,
          redirectTo: `${ENV.EXPO_PUBLIC_SITE_URL}/reset-password`,
        },
        {
          onError(error) {
            toast.show({
              label: error.error?.message || "Couldn’t send the email",
              variant: "danger",
            });
          },
          onSuccess() {
            setSentTo(email);
          },
        }
      );
    },
    validators: { onSubmit: schema },
  });

  if (sentTo) {
    return (
      <Text
        accessibilityLiveRegion="polite"
        className="text-foreground font-sans text-[17px] leading-[24px]"
      >
        If {sentTo} has an account, we’ve sent it a link to choose a new
        password. It works for one hour. Open it on any device, then sign in
        here with the new password.
      </Text>
    );
  }

  return (
    <form.Subscribe
      selector={(state) => ({
        error: state.errorMap.onSubmit ? "Enter a valid email address" : null,
        isSubmitting: state.isSubmitting,
      })}
    >
      {({ error, isSubmitting }) => (
        <View className="gap-3">
          <FieldError isInvalid={!!error}>{error}</FieldError>
          <form.Field name="email">
            {(field) => (
              <TextField>
                <Label>Email</Label>
                <Input
                  autoCapitalize="none"
                  autoComplete="email"
                  className="h-12 rounded-[14px]"
                  keyboardType="email-address"
                  onBlur={field.handleBlur}
                  onChangeText={field.handleChange}
                  onSubmitEditing={form.handleSubmit}
                  placeholder="email@example.com"
                  returnKeyType="send"
                  textContentType="emailAddress"
                  value={field.state.value}
                />
              </TextField>
            )}
          </form.Field>
          <BigButton
            className="mt-2"
            isLoading={isSubmitting}
            label="Send reset link"
            onPress={form.handleSubmit}
          />
        </View>
      )}
    </form.Subscribe>
  );
}

export { ForgotPassword };
