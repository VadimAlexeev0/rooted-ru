import { useForm } from "@tanstack/react-form";
import { router } from "expo-router";
import { FieldError, Input, Label, TextField, useToast } from "heroui-native";
import { useRef } from "react";
import type { TextInput } from "react-native";
import { Linking, Text, View } from "react-native";
import { z } from "zod";

import { BigButton } from "@/components/ui/big-button";
import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { ENV } from "@/src/env";
import { queryClient } from "@/utils/orpc";

const signUpSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Enter a valid email address"),
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .min(2, "Name must be at least 2 characters"),
  password: z
    .string()
    .min(1, "Password is required")
    .min(8, "Use at least 8 characters"),
});

function getErrorMessage(error: unknown): string | null {
  if (!error) {
    return null;
  }

  if (typeof error === "string") {
    return error;
  }

  if (Array.isArray(error)) {
    for (const issue of error) {
      const message = getErrorMessage(issue);
      if (message) {
        return message;
      }
    }
    return null;
  }

  if (typeof error === "object" && error !== null) {
    const maybeError = error as { message?: unknown };
    if (typeof maybeError.message === "string") {
      return maybeError.message;
    }
  }

  return null;
}

export function SignUp() {
  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const { toast } = useToast();

  const form = useForm({
    defaultValues: {
      email: "",
      name: "",
      password: "",
    },
    onSubmit: async ({ value, formApi }) => {
      await authClient.signUp.email(
        {
          // The emailed confirmation link opens the website.
          callbackURL: `${ENV.EXPO_PUBLIC_SITE_URL}/today`,
          email: value.email.trim(),
          name: value.name.trim(),
          password: value.password,
        },
        {
          onError(error) {
            toast.show({
              label: error.error?.message || "Failed to sign up",
              variant: "danger",
            });
          },
          onSuccess() {
            analytics.track("account_created", { from: "sign_up" });
            formApi.reset();
            void queryClient.invalidateQueries();
            router.replace("/today");
          },
        }
      );
    },
    validators: {
      onSubmit: signUpSchema,
    },
  });

  return (
    <View>
      <form.Subscribe
        selector={(state) => ({
          isSubmitting: state.isSubmitting,
          validationError: getErrorMessage(state.errorMap.onSubmit),
        })}
      >
        {({ isSubmitting, validationError }) => {
          const formError = validationError;

          return (
            <>
              <FieldError isInvalid={!!formError} className="mb-3">
                {formError}
              </FieldError>

              <View className="gap-3">
                <form.Field name="name">
                  {(field) => (
                    <TextField>
                      <Label>Name</Label>
                      <Input
                        className="h-12 rounded-[14px]"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChangeText={field.handleChange}
                        placeholder="Your name"
                        autoComplete="name"
                        textContentType="name"
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => {
                          emailInputRef.current?.focus();
                        }}
                      />
                    </TextField>
                  )}
                </form.Field>

                <form.Field name="email">
                  {(field) => (
                    <TextField>
                      <Label>Email</Label>
                      <Input
                        className="h-12 rounded-[14px]"
                        ref={emailInputRef}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChangeText={field.handleChange}
                        placeholder="email@example.com"
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoComplete="email"
                        textContentType="emailAddress"
                        returnKeyType="next"
                        blurOnSubmit={false}
                        onSubmitEditing={() => {
                          passwordInputRef.current?.focus();
                        }}
                      />
                    </TextField>
                  )}
                </form.Field>

                <form.Field name="password">
                  {(field) => (
                    <TextField>
                      <Label>Password</Label>
                      <Input
                        className="h-12 rounded-[14px]"
                        ref={passwordInputRef}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChangeText={field.handleChange}
                        placeholder="••••••••"
                        secureTextEntry
                        autoComplete="new-password"
                        textContentType="newPassword"
                        returnKeyType="go"
                        onSubmitEditing={form.handleSubmit}
                      />
                    </TextField>
                  )}
                </form.Field>

                <BigButton
                  className="mt-2"

                  isLoading={isSubmitting}

                  label="Create account"

                  onPress={form.handleSubmit}
                />
                <Text className="text-muted-foreground mt-1 text-center font-sans text-[13px] leading-[18px]">
                  By creating an account you agree to the{" "}
                  <Text
                    accessibilityRole="link"
                    className="text-primary font-sans-medium"
                    onPress={() =>
                      Linking.openURL(`${ENV.EXPO_PUBLIC_SITE_URL}/terms`)
                    }
                  >
                    Terms
                  </Text>{" "}
                  and{" "}
                  <Text
                    accessibilityRole="link"
                    className="text-primary font-sans-medium"
                    onPress={() =>
                      Linking.openURL(`${ENV.EXPO_PUBLIC_SITE_URL}/privacy`)
                    }
                  >
                    Privacy policy
                  </Text>
                  .
                </Text>
              </View>
            </>
          );
        }}
      </form.Subscribe>
    </View>
  );
}
