import { createFileRoute } from "@tanstack/react-router";

import { FaqList } from "@/components/marketing/faq-list";
import { MarketingPage, Section } from "@/components/marketing/marketing-page";
import { PickList, pickListData } from "@/components/marketing/pick-list";
import { NOT_A_COURSE, WORDS_FIRST } from "@/content/faq";
import { PICKS } from "@/content/picks";
import { marketingHead, publicPage } from "@/lib/page-head";
import { faqPageData } from "@/lib/structured-data";

const PATH = "/best-russian-vocabulary-apps";
const TITLE = "The best apps for learning Russian vocabulary in 2026";
const DESCRIPTION =
  "Six apps for learning Russian words, compared fairly: Rooted Russian, Anki, Duolingo, Memrise, Clozemaster and OpenRussian, with what each is best for and what it costs.";
const QUESTIONS = [WORDS_FIRST, NOT_A_COURSE];

export const Route = createFileRoute("/best-russian-vocabulary-apps")({
  component: Roundup,
  head: () =>
    marketingHead({
      description: DESCRIPTION,
      path: PATH,
      structuredData: [pickListData(PICKS, TITLE), faqPageData(QUESTIONS)],
      title: TITLE,
    }),
});

function Roundup() {
  return (
    <MarketingPage
      lede={
        <>
          <p>
            For the most common Russian words with nothing to set up, use Rooted
            Russian. For your own flashcards, Anki. For a complete beginner
            course, Duolingo. For native speaker videos, Memrise. For words in
            thousands of sentences, Clozemaster. To look words up, OpenRussian.
          </p>
          <p className="text-muted-foreground">
            We make Rooted Russian, so it’s first on our list. Every other entry
            links to a full comparison with sources, and says plainly where that
            app is the better choice.
          </p>
        </>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <Section id="why-vocabulary" title="Why vocabulary matters most">
        <p>
          Vocabulary is the foundation of any language, and early on it matters
          more than grammar. Get an ending wrong and you sound a little funny,
          but people still understand you. Without the word, there’s nothing to
          say.
        </p>
      </Section>

      <Section id="picks" title="The apps">
        <PickList picks={PICKS} />
      </Section>

      <Section id="how-we-chose" title="How we chose">
        <p>
          We looked at what matters for learning Russian words: whether the
          words come in a useful order, whether stress is marked, how the audio
          is made, how reviews are scheduled, and what the free plan allows.
          Facts about each app come from its own pages and its UK App Store
          listing, checked in October 2026.
        </p>
      </Section>

      <FaqList items={QUESTIONS} />
    </MarketingPage>
  );
}
