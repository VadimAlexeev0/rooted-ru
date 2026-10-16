import { Link } from "@tanstack/react-router";

import { Wordmark } from "../wordmark";

export function SiteFooter() {
  return (
    <footer className="border-border mx-auto grid max-w-[1200px] gap-4 border-t px-4 py-10 sm:grid-cols-12 sm:px-6">
      <Wordmark className="sm:col-span-4" />
      <p className="text-muted-foreground text-sm sm:col-span-6">
        Words, forms and meanings come from Wiktionary contributors; example
        sentences from Tatoeba contributors.{" "}
        <Link
          className="text-foreground inline-block py-1 underline underline-offset-4"
          to="/sources"
        >
          Sources and licences
        </Link>{" "}
        ·{" "}
        <Link
          className="text-foreground inline-block py-1 underline underline-offset-4"
          to="/privacy"
        >
          Privacy
        </Link>{" "}
        ·{" "}
        <Link
          className="text-foreground inline-block py-1 underline underline-offset-4"
          to="/terms"
        >
          Terms
        </Link>
      </p>
      <Link
        className="-ml-2 px-2 py-3 text-sm underline-offset-4 hover:underline sm:col-span-2 sm:-mr-2 sm:ml-0 sm:justify-self-end"
        to="/login"
      >
        Sign in
      </Link>
    </footer>
  );
}
