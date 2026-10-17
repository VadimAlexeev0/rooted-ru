import type { ReactNode } from "react";

import { formatDate } from "@/lib/format-date";

import { SiteFooter } from "../welcome/site-footer";
import { SiteHeader } from "../welcome/site-header";
import { AuthorBio } from "./author-bio";
import { GetStarted } from "./get-started";

/**
 * How it works, FAQ, the comparisons and the roundup: the pitch up top,
 * sections on the ground, then the way in and who wrote it.
 */
export function MarketingPage({
  children,
  lede,
  title,
  updated,
}: {
  children: ReactNode;
  /** The short answer, in plain sentences an assistant can quote. */
  lede: ReactNode;
  title: string;
  /** YYYY-MM-DD */
  updated: string;
}) {
  return (
    <>
      <SiteHeader />
      <div aria-hidden className="bg-primary/40 h-px w-full" />
      <main id="main">
        <article className="mx-auto grid max-w-3xl gap-10 px-4 pt-10 pb-16 sm:px-6 sm:pt-14">
          <header className="grid gap-5">
            <h1 className="font-headword text-[clamp(2rem,5vw,3.25rem)] leading-[1.08] font-medium tracking-[-0.015em] text-balance">
              {title}
            </h1>
            <div className="grid max-w-2xl gap-4 text-[17px]/[26px]">
              {lede}
            </div>
            <p className="text-muted-foreground text-sm">
              By Vadim Alexeev · Updated{" "}
              <time dateTime={updated}>{formatDate(updated)}</time>
            </p>
          </header>
          {children}
          <GetStarted />
          <AuthorBio />
        </article>
      </main>
      <SiteFooter />
    </>
  );
}

/** One titled section of a marketing page. */
export function Section({
  children,
  id,
  title,
}: {
  children: ReactNode;
  id: string;
  title: string;
}) {
  return (
    <section aria-labelledby={id} className="grid gap-4">
      <h2
        className="font-headword text-[clamp(1.5rem,3vw,2rem)] leading-[1.15] font-medium tracking-[-0.01em]"
        id={id}
      >
        {title}
      </h2>
      <div className="grid max-w-2xl gap-4 leading-relaxed">{children}</div>
    </section>
  );
}
