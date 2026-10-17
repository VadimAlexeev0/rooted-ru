import { Button } from "@rooted-ru/ui/components/button";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { RootFamily } from "@/components/welcome/root-family";
import { SiteFooter } from "@/components/welcome/site-footer";
import { SiteHeader } from "@/components/welcome/site-header";
import { StageDepth } from "@/components/welcome/stage-depth";
import { StoreBadges } from "@/components/welcome/store-badges";
import { authClient } from "@/lib/auth-client";
import { SITE_URL } from "@/lib/site";
import { appJsonLd } from "@/lib/structured-data";

const TITLE = "Rooted Russian: Russian words that stay";
const DESCRIPTION =
  "Learn Russian vocabulary a few minutes a day. Each word comes back just before you'd forget it, next to the words it grows from. No account needed to start.";

export const Route = createFileRoute("/")({
  component: Welcome,
  head: () => ({
    links: [{ href: `${SITE_URL}/`, rel: "canonical" }],
    meta: [
      { title: TITLE },
      { content: DESCRIPTION, name: "description" },
      { content: TITLE, property: "og:title" },
      { content: DESCRIPTION, property: "og:description" },
      { content: "website", property: "og:type" },
    ],
    scripts: [appJsonLd],
  }),
});

/** Welcome (product spec §7.1): studying within a minute, no account needed. */
function Welcome() {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const [starting, setStarting] = useState(false);

  // Signed-in learners go straight to Today. Rendered on the server for
  // everyone else, so the page is real HTML before any script runs.
  useEffect(() => {
    if (session && !starting) {
      void navigate({ replace: true, to: "/today" });
    }
  }, [session, starting, navigate]);

  const start = async () => {
    setStarting(true);
    const result = await authClient.signIn.anonymous();
    if (result.error) {
      setStarting(false);
      return;
    }
    await navigate({ to: "/onboarding" });
  };

  return (
    <>
      <SiteHeader />

      <main id="main">
        <section
          aria-labelledby="pitch"
          className="mx-auto grid max-w-[1200px] gap-6 px-4 pt-10 pb-12 sm:grid-cols-12 sm:px-6 sm:pt-16"
        >
          <h1
            className="font-headword text-[clamp(2.75rem,8vw,7rem)] leading-[1] font-medium tracking-[-0.025em] text-balance sm:col-span-11"
            id="pitch"
          >
            A few minutes a day, and the words stay.
          </h1>
          <p className="text-muted-foreground max-w-xl text-[17px]/[26px] sm:col-span-7">
            Each word comes back just before you’d forget it, next to the words
            it grows from. Russian builds most of its vocabulary from roots, so
            every word you keep makes the next one easier.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:col-span-12">
            <Button disabled={starting} onClick={start} size="xl">
              Start learning
            </Button>
            <span className="text-muted-foreground text-sm text-pretty">
              No account needed. Your first round starts straight away.
            </span>
          </div>
        </section>

        <section aria-labelledby="family" className="relative pb-8 sm:pb-12">
          <div aria-hidden className="bg-primary/40 h-px w-full" />
          <div className="mx-auto max-w-[1200px] px-4 pt-6 sm:px-6">
            <h2 className="sr-only" id="family">
              One root, many words
            </h2>
            <RootFamily />
            <p className="text-muted-foreground mx-auto mt-2 max-w-md text-center text-sm text-balance">
              <span lang="ru">Ход</span> means going. Know one of these words
              and the other six are already half familiar.
            </p>
          </div>
        </section>

        <section
          aria-labelledby="stages"
          className="mx-auto grid max-w-[1200px] gap-8 px-4 pt-12 pb-16 sm:grid-cols-12 sm:px-6 sm:pt-16 sm:pb-24"
        >
          <div className="grid content-start gap-3 sm:col-span-5">
            <h2
              className="font-headword text-[clamp(1.75rem,3.5vw,2.5rem)] leading-[1.1] font-medium tracking-[-0.01em]"
              id="stages"
            >
              How a word takes root
            </h2>
            <p className="text-muted-foreground max-w-sm">
              The gaps between reviews grow as the word gets stronger. You
              always see where each word stands.
            </p>
          </div>
          <div className="sm:col-span-6 sm:col-start-7">
            <StageDepth />
          </div>
        </section>

        <section
          aria-labelledby="words-first"
          className="border-border mx-auto grid max-w-[1200px] gap-8 border-t px-4 pt-12 pb-16 sm:grid-cols-12 sm:px-6 sm:pt-16 sm:pb-24"
        >
          <h2
            className="font-headword text-[clamp(1.75rem,3.5vw,2.5rem)] leading-[1.1] font-medium tracking-[-0.01em] sm:col-span-5"
            id="words-first"
          >
            The vocabulary part of Russian
          </h2>
          <div className="grid content-start gap-6 sm:col-span-6 sm:col-start-7">
            <div className="text-muted-foreground grid max-w-xl gap-4 text-[17px]/[26px]">
              <p>
                Rooted Russian isn’t a complete course. It doesn’t teach grammar
                or conversation. It teaches the words, because everything else
                is built on them.
              </p>
              <p>
                Get an ending wrong and you sound a little funny, but people
                still understand you. Without the word, there’s nothing to say.
              </p>
            </div>
            <div className="grid gap-3">
              <p className="text-sm">On iPhone and Android, too.</p>
              <StoreBadges />
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
