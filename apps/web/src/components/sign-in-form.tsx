import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { errorProps, FieldErrors } from "@/components/field-errors";
import { TwoFactorStep } from "@/components/two-factor-step";
import { authClient } from "@/lib/auth-client";

export default function SignInForm({
  next,
  onForgotPassword,
  onSwitchToSignUp,
}: {
  /** The page to return to, when signing in again after a session ended. */
  next?: string;
  onForgotPassword: () => void;
  onSwitchToSignUp: () => void;
}) {
  const navigate = useNavigate({
    from: "/",
  });
  // The password was right and the account has two-factor sign-in on.
  const [needsCode, setNeedsCode] = useState(false);

  const signedIn = () => {
    if (next) {
      navigate({ href: next });
    } else {
      navigate({ to: "/today" });
    }
    toast.success("Sign in successful");
  };

  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      await authClient.signIn.email(
        {
          email: value.email,
          password: value.password,
        },
        {
          onError: (error) => {
            toast.error(error.error.message || error.error.statusText);
          },
          onSuccess: (context) => {
            if (context.data?.twoFactorRedirect) {
              setNeedsCode(true);
              return;
            }
            signedIn();
          },
        }
      );
    },
    validators: {
      onSubmit: z.object({
        email: z.email("Invalid email address"),
        password: z.string().min(8, "Password must be at least 8 characters"),
      }),
    },
  });

  if (needsCode) {
    return (
      <TwoFactorStep onBack={() => setNeedsCode(false)} onSignedIn={signedIn} />
    );
  }

  return (
    <div className="w-full">
      <h1 className="font-headword mb-6 text-3xl font-medium">Welcome back</h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
        className="space-y-4"
      >
        <div>
          <form.Field name="email">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>Email</Label>
                <Input
                  {...errorProps(field)}
                  id={field.name}
                  name={field.name}
                  autoComplete="email"
                  type="email"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
                <FieldErrors field={field} />
              </div>
            )}
          </form.Field>
        </div>

        <div>
          <form.Field name="password">
            {(field) => (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label htmlFor={field.name}>Password</Label>
                  <Button
                    variant="link"
                    type="button"
                    onClick={onForgotPassword}
                    className="text-primary h-auto px-0 py-1 text-sm"
                  >
                    Forgot password?
                  </Button>
                </div>
                <Input
                  {...errorProps(field)}
                  id={field.name}
                  name={field.name}
                  autoComplete="current-password"
                  type="password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
                <FieldErrors field={field} />
              </div>
            )}
          </form.Field>
        </div>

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
              {isSubmitting ? "Signing in…" : "Sign in"}
            </Button>
          )}
        </form.Subscribe>
      </form>

      <div className="mt-4">
        <Button
          variant="link"
          onClick={onSwitchToSignUp}
          className="text-primary h-auto px-0 py-2"
        >
          Create an account instead
        </Button>
      </div>
    </div>
  );
}
