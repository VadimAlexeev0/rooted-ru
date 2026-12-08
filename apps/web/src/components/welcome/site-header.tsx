import { Link } from "@tanstack/react-router";

import { authClient } from "@/lib/auth-client";

import { SkipLink } from "../skip-link";
import { Wordmark } from "../wordmark";

/**
 * Public pages: wordmark home, and the way in for returning learners. A
 * signed-in learner gets a link back to Today instead.
 */
export function SiteHeader({ signIn = true }: { signIn?: boolean }) {
  const { data: session } = authClient.useSession();
  return (
    <>
      <SkipLink />
      <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between px-4 py-3 sm:px-6">
        <Link aria-label="Rooted Russian home" className="py-2" to="/">
          <Wordmark />
        </Link>
        {signIn ? (
          <Link
            className="-mr-2 px-2 py-3 text-sm underline-offset-4 hover:underline"
            to={session ? "/today" : "/login"}
          >
            {session ? "Go to Today" : "I have an account"}
          </Link>
        ) : null}
      </header>
    </>
  );
}
