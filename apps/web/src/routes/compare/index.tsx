import { Link, createFileRoute } from "@tanstack/react-router";

import { MarketingPage } from "@/components/marketing/marketing-page";
import { COMPARISONS } from "@/content/comparisons";
import { marketingHead, publicPage } from "@/lib/page-head";

const PATH = "/compare";
const TITLE = "Rooted Russian compared with other Russian apps";
const DESCRIPTION =
  "Rooted Russian side by side with Anki, Duolingo, Memrise, Clozemaster and OpenRussian: price, method, stress, audio and review scheduling, with sources.";

export const Route = createFileRoute("/compare/")({
  component: CompareIndex,
  head: () =>
    marketingHead({ description: DESCRIPTION, path: PATH, title: TITLE }),
});

const link = "underline underline-offset-4";

function CompareIndex() {
  return (
    <MarketingPage
      lede={
        <p>
          Rooted Russian teaches vocabulary: about 5,000 of the most common
          Russian words, with stress, audio and root families, on an FSRS
          schedule. Here is how it compares with the other apps people use for
          Russian, including where each of them is the better choice.
        </p>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <ul className="grid gap-8">
        {COMPARISONS.map((entry) => (
          <li
            className="border-primary/35 grid gap-2 border-l pl-6"
            key={entry.slug}
          >
            <h2 className="text-lg font-semibold">
              <Link
                className={link}
                params={{ slug: entry.slug }}
                to="/compare/$slug"
              >
                {entry.title}
              </Link>
            </h2>
            <p className="max-w-2xl leading-relaxed">{entry.verdict[0]}</p>
          </li>
        ))}
        <li className="border-primary/35 grid gap-2 border-l pl-6">
          <h2 className="text-lg font-semibold">
            <Link className={link} to="/best-russian-vocabulary-apps">
              The best apps for learning Russian vocabulary
            </Link>
          </h2>
          <p className="max-w-2xl leading-relaxed">
            All six side by side, with what each is best for.
          </p>
        </li>
        <li className="border-primary/35 grid gap-2 border-l pl-6">
          <h2 className="text-lg font-semibold">
            <Link className={link} to="/alternatives/duolingo">
              Duolingo alternatives for learning Russian
            </Link>
          </h2>
          <p className="max-w-2xl leading-relaxed">
            Where to go when you want more words than Duolingo gives you.
          </p>
        </li>
      </ul>
    </MarketingPage>
  );
}
