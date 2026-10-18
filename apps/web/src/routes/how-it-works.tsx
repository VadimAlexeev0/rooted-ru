import { PLANS, TRIAL_DAYS } from "@rooted-ru/client/billing/plans";
import { Link, createFileRoute } from "@tanstack/react-router";

import { FaqList } from "@/components/marketing/faq-list";
import { MarketingPage, Section } from "@/components/marketing/marketing-page";
import { RootFamily } from "@/components/welcome/root-family";
import { StageDepth } from "@/components/welcome/stage-depth";
import { NOT_A_COURSE, WORDS_FIRST } from "@/content/faq";
import { marketingHead, publicPage } from "@/lib/page-head";
import { faqPageData } from "@/lib/structured-data";

const PATH = "/how-it-works";
const TITLE = "How Rooted Russian works";
const DESCRIPTION =
  "Rooted Russian teaches the 5,000 most common Russian words, grouped by root, with stress marks and audio, on an FSRS spaced repetition schedule.";
const QUESTIONS = [WORDS_FIRST, NOT_A_COURSE];

export const Route = createFileRoute("/how-it-works")({
  component: HowItWorks,
  head: () =>
    marketingHead({
      description: DESCRIPTION,
      path: PATH,
      structuredData: [faqPageData(QUESTIONS)],
      title: TITLE,
    }),
});

const link = "underline underline-offset-4";

function HowItWorks() {
  return (
    <MarketingPage
      lede={
        <>
          <p>
            Rooted Russian teaches Russian vocabulary: about 5,000 of the most
            common words, in order of how often Russians use them. Each word
            shows its stress, has audio, and sits next to the words that share
            its root. A spaced repetition schedule brings it back just before
            you’d forget it.
          </p>
          <p className="text-muted-foreground">
            It’s the vocabulary part of learning Russian, not a complete course.
            A few minutes a day is enough.
          </p>
        </>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <Section id="words-first" title="Why vocabulary first">
        <p>
          Vocabulary is the foundation of any language, and early on it matters
          more than grammar. Get an ending wrong and you sound a little funny,
          but people still understand you. Without the word, there’s nothing to
          say.
        </p>
        <p>
          So Rooted Russian spends your time on one thing: getting the words
          into long-term memory and keeping them there.
        </p>
      </Section>

      <Section id="common-first" title="The most common words first">
        <p>
          Words come in order of frequency, so your first hundred are the
          hundred you’ll meet most. There’s no placement test. The app works out
          your level from your answers and shows it as roughly how many of the
          most common words you know, such as “You know roughly the top 1,500
          words”. New words come from just beyond that point.
        </p>
      </Section>

      <Section id="roots" title="Words grouped by root">
        <p>
          Russian builds most of its vocabulary from roots.{" "}
          <span lang="ru">Ход</span> means going, and it gives you exit,
          entrance, crossing, to arrive and to leave. When a new word shares a
          root with one you already know, the app shows it: “Same root as{" "}
          <span lang="ru">вы́ход</span> (exit), which you know.” Every word you
          keep makes the next one easier.
        </p>
      </Section>
      <div className="-mx-4 sm:-mx-6">
        <RootFamily />
      </div>

      <Section id="stress" title="Stress, ё and audio on every word">
        <p>
          Russian spelling doesn’t show stress, and stress changes how a word
          sounds. Every word in Rooted Russian shows its stress mark, keeps ё
          where Russian uses it, and has audio in a natural AI voice. The audio
          is generated from stress-marked text, so the stress lands where it
          should, with clear pronunciation.
        </p>
      </Section>

      <Section id="schedule" title="Reviews timed by FSRS">
        <p>
          Reviews are scheduled with FSRS, a modern spaced repetition algorithm.
          It predicts when you’re about to forget each word and brings it back
          just before. The gaps grow as the word gets stronger, from days to
          months.
        </p>
        <p>
          You never rate yourself on a scale, so there’s nothing to
          second-guess: you say whether you remembered, pick the meaning or type
          the word. Every word shows where it stands: Learning, Growing, Solid
          or Rooted.
        </p>
      </Section>
      <StageDepth />

      <Section id="daily" title="A few minutes a day">
        <p>
          A round is 20 cards by default, or 10 or 40 if you prefer. Reviews
          that are due come first, then new words. The app adds about six new
          words a round, fewer when you’re forgetting more and more when you’re
          remembering well, so the pile never gets out of hand.
        </p>
      </Section>

      <Section id="limits" title="What it doesn’t do">
        <p>
          Rooted Russian doesn’t teach grammar or conversation. You can’t add
          your own words or decks: the content is prepared for you, so there’s
          nothing to build or tune. Reviews need an internet connection.
        </p>
      </Section>

      <Section id="sources" title="Where the words come from">
        <p>
          Words, forms and meanings come from Wiktionary contributors, and
          example sentences from Tatoeba contributors.{" "}
          <Link className={link} to="/sources">
            Sources and licences
          </Link>{" "}
          lists each one.
        </p>
      </Section>

      <Section id="price" title="Free, with Premium extras">
        <p>
          Studying is free: unlimited reviews and new words, search, word detail
          and audio. Premium is {PLANS.monthly.price} a month or{" "}
          {PLANS.yearly.price} a year, with a {TRIAL_DAYS}-day free trial, and
          adds every Explore set, practice games, and typing and listening
          practice. If you stop paying, you keep every word you learned.
        </p>
        <p>
          More in the{" "}
          <Link className={link} to="/faq">
            questions and answers
          </Link>
          .
        </p>
      </Section>

      <FaqList items={QUESTIONS} />
    </MarketingPage>
  );
}
