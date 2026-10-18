import { Stressed } from "@rooted-ru/ui/components/stressed";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";

import ForgotPasswordForm from "@/components/forgot-password-form";
import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";
import { SiteHeader } from "@/components/welcome/site-header";
import { SITE_URL } from "@/lib/site";

const DESCRIPTION =
  "Sign in to Rooted Russian, or create an account to keep your words and their schedule on every device.";

export const Route = createFileRoute("/login")({
  component: Login,
  head: () => ({
    links: [{ href: `${SITE_URL}/login`, rel: "canonical" }],
    meta: [
      { title: "Sign in · Rooted Russian" },
      { content: DESCRIPTION, name: "description" },
      { content: "Sign in · Rooted Russian", property: "og:title" },
      { content: DESCRIPTION, property: "og:description" },
    ],
  }),
  validateSearch: z.object({
    mode: z.enum(["signin", "signup", "forgot"]).optional(),
    /** Where to go after signing in; only paths on this site. */
    redirect: z.string().optional(),
  }),
});

/** A same-site path to return to, never another origin. */
function safeRedirect(path: string | undefined): string | undefined {
  return path?.startsWith("/") && !path.startsWith("//") ? path : undefined;
}

function Login() {
  const { mode = "signin", redirect } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const setMode = (next: "signin" | "signup" | "forgot") =>
    navigate({ replace: true, search: { mode: next, redirect } });

  return (
    <>
      <SiteHeader signIn={false} />
      <div aria-hidden className="bg-primary/40 h-px w-full" />
      <main
        className="mx-auto grid max-w-[1200px] gap-10 px-4 pt-10 pb-20 sm:min-h-[calc(100svh-8rem)] sm:grid-cols-12 sm:content-center sm:px-6"
        id="main"
      >
        <div className="grid content-start gap-4 sm:col-span-5">
          <Stressed
            className="font-headword text-[44px]/[52px] font-medium"
            text="ко́рень"
          />
          <p className="text-muted-foreground max-w-sm text-[17px]/[26px]">
            <span lang="ru">Ко́рень</span> is Russian for root. An account keeps
            every word you’ve studied, and when each one is due, on the web and
            in the app.
          </p>
        </div>
        <div className="border-primary/35 sm:col-span-5 sm:col-start-8 sm:border-l sm:pl-10">
          {mode === "signin" ? (
            <SignInForm
              next={safeRedirect(redirect)}
              onForgotPassword={() => setMode("forgot")}
              onSwitchToSignUp={() => setMode("signup")}
            />
          ) : null}
          {mode === "signup" ? (
            <SignUpForm onSwitchToSignIn={() => setMode("signin")} />
          ) : null}
          {mode === "forgot" ? (
            <ForgotPasswordForm onBack={() => setMode("signin")} />
          ) : null}
        </div>
      </main>
    </>
  );
}
