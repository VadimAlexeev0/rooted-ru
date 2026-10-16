import { Button } from "@rooted-ru/ui/components/button";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { analytics } from "@/lib/analytics";

import { SiteHeader } from "./welcome/site-header";

/** Any page that throws while loading or rendering lands here. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => {
    console.error(error);
    analytics().captureException(error, "route");
  }, [error]);
  return (
    <div className="grid min-h-svh grid-rows-[auto_1fr]">
      <SiteHeader signIn={false} />
      <main
        className="mx-auto grid max-w-[1200px] content-center gap-4 px-4 pb-24 text-center sm:px-6"
        id="main"
      >
        <h1 className="font-headword text-[clamp(2rem,5vw,3.25rem)] leading-[1.1] font-medium tracking-[-0.01em] text-balance">
          Something went wrong.
        </h1>
        <p className="text-muted-foreground">
          Your progress is safe. Try again, or go back to the start.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-4">
          <Button
            onClick={() => {
              reset();
              void router.invalidate();
            }}
            size="lg"
          >
            Try again
          </Button>
          <Button
            nativeButton={false}
            render={<Link to="/" />}
            size="lg"
            variant="outline"
          >
            Back to the start
          </Button>
        </div>
      </main>
    </div>
  );
}
