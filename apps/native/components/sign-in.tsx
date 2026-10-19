import { useForm } from "@tanstack/react-form";
import { FieldError, Input, Label, TextField, useToast } from "heroui-native";
import { useRef, useState } from "react";
import type { TextInputInstance } from "react-native";
import { View } from "react-native";
import { z } from "zod";

import { TwoFactorStep } from "@/components/two-factor-step";
import { BigButton } from "@/components/ui/big-button";
import { authClient } from "@/lib/auth-client";
import { inputRef } from "@/lib/input-ref";
import { queryClient } from "@/utils/orpc";

const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Enter a valid email address"),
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

function SignIn() {
  const passwordInputRef = useRef<TextInputInstance>(null);
  const { toast } = useToast();
  // The password was right and the account has two-factor sign-in on.
  const [needsCode, setNeedsCode] = useState(false);

  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
    onSubmit: async ({ value, formApi }) => {
      await authClient.signIn.email(
        {
          email: value.email.trim(),
          password: value.password,
        },
        {
          onError(error) {
            toast.show({
              label: error.error?.message || "Failed to sign in",
              variant: "danger",
            });
          },
          onSuccess(context) {
            formApi.reset();
            if (context.data?.twoFactorRedirect) {
              setNeedsCode(true);
              return;
            }
            void queryClient.invalidateQueries();
          },
        }
      );
    },
    validators: {
      onSubmit: signInSchema,
    },
  });

  if (needsCode) {
    return <TwoFactorStep onBack={() => setNeedsCode(false)} />;
  }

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
                <form.Field name="email">
                  {(field) => (
                    <TextField>
                      <Label>Email</Label>
                      <Input
                        className="h-12 rounded-[14px]"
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
                        ref={inputRef(passwordInputRef)}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChangeText={field.handleChange}
                        placeholder="••••••••"
                        secureTextEntry
                        autoComplete="password"
                        textContentType="password"
                        returnKeyType="go"
                        onSubmitEditing={form.handleSubmit}
                      />
                    </TextField>
                  )}
                </form.Field>

                <BigButton
                  className="mt-2"

                  isLoading={isSubmitting}

                  label="Sign in"

                  onPress={form.handleSubmit}
                />
              </View>
            </>
          );
        }}
      </form.Subscribe>
    </View>
  );
}

export { SignIn };
