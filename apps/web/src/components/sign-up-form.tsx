import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";

import { errorProps, FieldErrors } from "@/components/field-errors";
import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";

export default function SignUpForm({
  onSwitchToSignIn,
}: {
  onSwitchToSignIn: () => void;
}) {
  const navigate = useNavigate({
    from: "/",
  });

  const form = useForm({
    defaultValues: {
      email: "",
      name: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      await authClient.signUp.email(
        {
          // Where the emailed confirmation link lands.
          callbackURL: `${window.location.origin}/today`,
          email: value.email,
          name: value.name,
          password: value.password,
        },
        {
          onError: (error) => {
            toast.error(error.error.message || error.error.statusText);
          },
          onSuccess: () => {
            analytics().track("account_created", { from: "sign_up" });
            // Today sends a new learner on to the onboarding questions.
            // A new account always starts with onboarding.
            navigate({ to: "/onboarding" });
          },
        }
      );
    },
    validators: {
      onSubmit: z.object({
        email: z.email("Invalid email address"),
        name: z.string().min(2, "Name must be at least 2 characters"),
        password: z.string().min(8, "Password must be at least 8 characters"),
      }),
    },
  });

  return (
    <div className="w-full">
      <h1 className="font-headword mb-6 text-3xl font-medium">
        Create an account
      </h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
        className="space-y-4"
      >
        <div>
          <form.Field name="name">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>Name</Label>
                <Input
                  autoComplete="name"
                  {...errorProps(field)}
                  id={field.name}
                  name={field.name}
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
                <Label htmlFor={field.name}>Password</Label>
                <Input
                  {...errorProps(field)}
                  id={field.name}
                  name={field.name}
                  autoComplete="new-password"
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
              {isSubmitting ? "Creating your account…" : "Create account"}
            </Button>
          )}
        </form.Subscribe>
      </form>

      <p className="text-muted-foreground mt-4 text-sm">
        By creating an account you agree to the{" "}
        <Link
          className="text-foreground underline underline-offset-4"
          to="/terms"
        >
          Terms
        </Link>{" "}
        and{" "}
        <Link
          className="text-foreground underline underline-offset-4"
          to="/privacy"
        >
          Privacy policy
        </Link>
        .
      </p>

      <div className="mt-4">
        <Button
          variant="link"
          onClick={onSwitchToSignIn}
          className="text-primary h-auto px-0 py-2"
        >
          I already have an account
        </Button>
      </div>
    </div>
  );
}
