import { Link } from "@tanstack/react-router";

import { SkipLink } from "../skip-link";
import { Wordmark } from "../wordmark";

/** Public pages: wordmark home, and the way in for returning learners. */
export function SiteHeader({ signIn = true }: { signIn?: boolean }) {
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
            to="/login"
          >
            I have an account
          </Link>
        ) : null}
      </header>
    </>
  );
}
