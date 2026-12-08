import { Button } from "@rooted-ru/ui/components/button";
import { Link } from "@tanstack/react-router";
import { useEffect } from "react";

import { SiteHeader } from "./welcome/site-header";

/** 404: a root with nothing grown from it (docs/web-design.md). */
export function NotFound() {
  useEffect(() => {
    document.title = "Page not found · Rooted Russian";
  }, []);
  return (
    <div className="grid min-h-svh grid-rows-[auto_1fr]">
      <SiteHeader signIn={false} />
      <main className="grid content-center gap-10 pb-24" id="main">
        <div className="mx-auto grid max-w-[1200px] gap-3 px-4 text-center sm:px-6">
          <h1 className="font-headword text-[clamp(2rem,5vw,3.25rem)] leading-[1.1] font-medium tracking-[-0.01em] text-balance">
            This page didn’t take root.
          </h1>
          <p className="text-muted-foreground">
            The link may be old, or the address has a typo.
          </p>
        </div>
        <div aria-hidden className="grid justify-items-center">
          <div className="bg-primary/40 h-px w-full" />
          <svg className="text-primary h-48 w-24" viewBox="0 0 32 64">
            <path
              d="M16 0 C16 22, 12 30, 14 46 M16 14 C18 24, 22 30, 21 38"
              fill="none"
              opacity="0.45"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.25"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
        <div className="flex justify-center">
          <Button nativeButton={false} render={<Link to="/" />} size="lg">
            Back to the start
          </Button>
        </div>
      </main>
    </div>
  );
}
