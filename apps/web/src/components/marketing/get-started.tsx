import { Link } from "@tanstack/react-router";

import { StoreBadges } from "../welcome/store-badges";

/** The way in: the apps first, the browser as the no-install option. */
export function GetStarted() {
  return (
    <section
      aria-labelledby="get-started"
      className="bg-card grid gap-4 rounded-md p-6 sm:p-8"
    >
      <h2
        className="font-headword text-[clamp(1.5rem,3vw,2rem)] leading-[1.15] font-medium tracking-[-0.01em]"
        id="get-started"
      >
        Start learning free
      </h2>
      <p className="text-muted-foreground max-w-xl">
        Reviews and new words are free, forever. Your first round starts
        straight away.
      </p>
      <StoreBadges variant="default" />
      <p className="text-sm">
        <Link className="inline-block py-1 underline underline-offset-4" to="/">
          Or start in your browser, no account needed
        </Link>
      </p>
    </section>
  );
}
