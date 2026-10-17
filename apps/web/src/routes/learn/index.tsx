import { Link, createFileRoute } from "@tanstack/react-router";

import { MarketingPage } from "@/components/marketing/marketing-page";
import { GUIDES } from "@/content/guides";
import { marketingHead, publicPage } from "@/lib/page-head";

const PATH = "/learn";
const TITLE = "Guides to learning Russian vocabulary";
const DESCRIPTION =
  "Short guides to the problems Russian learners hit most: stress, review piles, stalling after Duolingo, which words to learn first and how to remember them.";

export const Route = createFileRoute("/learn/")({
  component: LearnIndex,
  head: () =>
    marketingHead({ description: DESCRIPTION, path: PATH, title: TITLE }),
});

const link = "underline underline-offset-4";

function LearnIndex() {
  return (
    <MarketingPage
      lede={
        <p>
          Short guides to the problems Russian learners run into most, why they
          happen, and what Rooted Russian does about each one, including what it
          doesn’t do.
        </p>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <ul className="grid gap-8">
        {GUIDES.map((entry) => (
          <li
            className="border-primary/35 grid gap-2 border-l pl-6"
            key={entry.slug}
          >
            <h2 className="text-lg font-semibold">
              <Link
                className={link}
                params={{ slug: entry.slug }}
                to="/learn/$slug"
              >
                {entry.title}
              </Link>
            </h2>
            <p className="max-w-2xl leading-relaxed">{entry.description}</p>
          </li>
        ))}
        <li className="border-primary/35 grid gap-2 border-l pl-6">
          <h2 className="text-lg font-semibold">
            <Link className={link} to="/learn/russian-cases">
              The six Russian cases, the short version
            </Link>
          </h2>
          <p className="max-w-2xl leading-relaxed">
            What each case does, the question it answers, and one word of each
            gender in all six, with stress marked.
          </p>
        </li>
      </ul>
    </MarketingPage>
  );
}
