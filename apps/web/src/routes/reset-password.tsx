import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";

import { SiteHeader } from "@/components/welcome/site-header";
import { authClient } from "@/lib/auth-client";

// The emailed reset link goes to the API, which checks the token and sends
// the browser here with ?token=, or with ?error=INVALID_TOKEN when it has
// expired or been used.
export const Route = createFileRoute("/reset-password")({
  component: ResetPassword,
  head: () => ({
    meta: [
      { title: "Choose a new password · Rooted Russian" },
      { content: "noindex", name: "robots" },
    ],
  }),
  validateSearch: z.object({
    error: z.string().optional(),
    token: z.string().optional(),
  }),
});

function ResetPassword() {
  const { error, token } = Route.useSearch();

  return (
    <>
      <SiteHeader signIn={false} />
      <div aria-hidden className="bg-primary/40 h-px w-full" />
      <main className="mx-auto max-w-md px-4 pt-10 pb-20 sm:px-6" id="main">
        {token && !error ? (
          <NewPasswordForm token={token} />
        ) : (
          <ExpiredLink missing={!(token || error)} />
        )}
      </main>
    </>
  );
}

function ExpiredLink({ missing }: { missing: boolean }) {
  return (
    <div className="grid gap-4">
      <h1 className="font-headword text-3xl font-medium">
        {missing ? "Open the link from your email" : "This link has expired"}
      </h1>
      <p className="text-muted-foreground text-[17px]/[26px]">
        {missing
          ? "This page sets a new password from the reset link we email you. Ask for a link if you don’t have one."
          : "Reset links work once, for one hour. Ask for a new one and use the latest email."}
      </p>
      <Button
        className="justify-self-start"
        nativeButton={false}
        render={<Link search={{ mode: "forgot" }} to="/login" />}
        size="lg"
      >
        Send a new link
      </Button>
    </div>
  );
}

function NewPasswordForm({ token }: { token: string }) {
  const navigate = useNavigate();
  const form = useForm({
    defaultValues: { confirm: "", password: "" },
    onSubmit: async ({ value }) => {
      await authClient.resetPassword(
        { newPassword: value.password, token },
        {
          onError: (failure) => {
            toast.error(failure.error.message || failure.error.statusText);
          },
          onSuccess: () => {
            toast.success("Password changed. Sign in with the new one.");
            navigate({ search: { mode: "signin" }, to: "/login" });
          },
        }
      );
    },
    validators: {
      onSubmit: z
        .object({
          confirm: z.string(),
          password: z.string().min(8, "Password must be at least 8 characters"),
        })
        .refine((value) => value.password === value.confirm, {
          message: "The passwords don’t match",
          path: ["confirm"],
        }),
    },
  });

  return (
    <div className="w-full">
      <h1 className="font-headword mb-3 text-3xl font-medium">
        Choose a new password
      </h1>
      <p className="text-muted-foreground mb-6 text-[17px]/[26px]">
        This signs you out on your other devices.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
        className="space-y-4"
      >
        {(["password", "confirm"] as const).map((name) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>
                  {name === "password" ? "New password" : "Type it again"}
                </Label>
                <Input
                  autoComplete="new-password"
                  id={field.name}
                  name={field.name}
                  type="password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
                {field.state.meta.errors.map((failure) => (
                  <p key={failure?.message} className="text-forgot text-sm">
                    {failure?.message}
                  </p>
                ))}
              </div>
            )}
          </form.Field>
        ))}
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
              {isSubmitting ? "Saving…" : "Save new password"}
            </Button>
          )}
        </form.Subscribe>
      </form>
    </div>
  );
}
