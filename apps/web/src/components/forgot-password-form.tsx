import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);

  const form = useForm({
    defaultValues: { email: "" },
    onSubmit: async ({ value }) => {
      await authClient.requestPasswordReset(
        {
          email: value.email,
          redirectTo: `${window.location.origin}/reset-password`,
        },
        {
          onError: (error) => {
            toast.error(error.error.message || error.error.statusText);
          },
          onSuccess: () => {
            setSentTo(value.email);
          },
        }
      );
    },
    validators: {
      onSubmit: z.object({ email: z.email("Invalid email address") }),
    },
  });

  return (
    <div className="w-full">
      <h1 className="font-headword mb-3 text-3xl font-medium">
        Reset your password
      </h1>
      {sentTo ? (
        <output className="block text-[17px]/[26px]">
          If <span className="font-medium">{sentTo}</span> has an account, we’ve
          sent it a link to choose a new password. It works for one hour. Check
          your spam folder if it hasn’t arrived in a few minutes.
        </output>
      ) : (
        <>
          <p className="text-muted-foreground mb-6 text-[17px]/[26px]">
            Enter the email you signed up with and we’ll send you a link.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              form.handleSubmit();
            }}
            className="space-y-4"
          >
            <form.Field name="email">
              {(field) => (
                <div className="space-y-2">
                  <Label htmlFor={field.name}>Email</Label>
                  <Input
                    autoComplete="email"
                    id={field.name}
                    name={field.name}
                    type="email"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                  {field.state.meta.errors.map((error) => (
                    <p key={error?.message} className="text-forgot text-sm">
                      {error?.message}
                    </p>
                  ))}
                </div>
              )}
            </form.Field>
            <form.Subscribe
              selector={(state) => ({ isSubmitting: state.isSubmitting })}
            >
              {({ isSubmitting }) => (
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Sending…" : "Send reset link"}
                </Button>
              )}
            </form.Subscribe>
          </form>
        </>
      )}
      <div className="mt-4">
        <Button
          variant="link"
          onClick={onBack}
          className="text-primary h-auto px-0 py-2"
        >
          Back to sign in
        </Button>
      </div>
    </div>
  );
}
