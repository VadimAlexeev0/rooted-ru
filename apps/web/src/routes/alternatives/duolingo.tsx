import { Link, createFileRoute } from "@tanstack/react-router";

import { MarketingPage, Section } from "@/components/marketing/marketing-page";
import { PickList, pickListData } from "@/components/marketing/pick-list";
import { GUIDES } from "@/content/guides";
import { PICKS } from "@/content/picks";
import { marketingHead, publicPage } from "@/lib/page-head";

const PATH = "/alternatives/duolingo";
const TITLE = "Duolingo alternatives for learning Russian";
const DESCRIPTION =
  "Want more Russian words than Duolingo gives you, with stress marks and no hearts or energy? Five alternatives compared: Rooted Russian, Anki, Memrise, Clozemaster and OpenRussian.";
const ALTERNATIVES = PICKS.filter((pick) => pick.name !== "Duolingo");

export const Route = createFileRoute("/alternatives/duolingo")({
  component: DuolingoAlternatives,
  head: () =>
    marketingHead({
      description: DESCRIPTION,
      path: PATH,
      structuredData: [pickListData(ALTERNATIVES, TITLE)],
      title: TITLE,
    }),
});

const link = "underline underline-offset-4";

function DuolingoAlternatives() {
  return (
    <MarketingPage
      lede={
        <>
          <p>
            If Duolingo isn’t giving you enough Russian words, try Rooted
            Russian: it teaches about 5,000 of the most common words in
            frequency order, with stress marks and audio on every word, and
            reviews and new words are free with no hearts, energy or ads.
          </p>
          <p className="text-muted-foreground">
            For your own flashcards, Anki. For native speaker videos, Memrise.
            For words in sentences, Clozemaster. To look words up, OpenRussian.
          </p>
        </>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <Section id="why" title="Why learners look beyond Duolingo for Russian">
        <p>
          Duolingo is a course: short lessons of sentences, listening and
          speaking. That suits a first taste of Russian. Learners tend to look
          elsewhere when they want more vocabulary faster, stress marked on
          every word, or practice that isn’t limited by hearts or energy.
        </p>
        <p>
          Vocabulary is usually the bottleneck. Get an ending wrong and you
          sound a little funny, but people still understand you. Without the
          word, there’s nothing to say.
        </p>
      </Section>

      <Section id="alternatives" title="The alternatives">
        <PickList picks={ALTERNATIVES} />
      </Section>

      <Section
        id="still-duolingo"
        title="When Duolingo is still the right choice"
      >
        <p>
          If you want one app that walks you through grammar, listening and
          speaking in order, Duolingo does that and Rooted Russian doesn’t.
          Rooted Russian is the vocabulary part of Russian, not a complete
          course.{" "}
          <Link
            className={link}
            params={{ slug: "duolingo" }}
            to="/compare/$slug"
          >
            Rooted Russian vs Duolingo
          </Link>{" "}
          compares them row by row.
        </p>
      </Section>

      <nav aria-labelledby="guides" className="grid gap-3">
        <h2 className="text-lg font-semibold" id="guides">
          Guides for Duolingo learners
        </h2>
        <ul className="grid gap-1">
          {GUIDES.filter((item) => item.compare.includes("duolingo")).map(
            (item) => (
              <li key={item.slug}>
                <Link
                  className={link}
                  params={{ slug: item.slug }}
                  to="/learn/$slug"
                >
                  {item.title}
                </Link>
              </li>
            )
          )}
          <li>
            <Link className={link} to="/learn/russian-cases">
              The six Russian cases, the short version
            </Link>
          </li>
        </ul>
      </nav>
    </MarketingPage>
  );
}
