import { Link, createFileRoute, notFound } from "@tanstack/react-router";

import { AppScreens } from "@/components/marketing/app-screens";
import { ComparisonTable } from "@/components/marketing/comparison-table";
import { FaqList } from "@/components/marketing/faq-list";
import { MarketingPage, Section } from "@/components/marketing/marketing-page";
import { RootFamily } from "@/components/welcome/root-family";
import { COMPARISONS, comparison } from "@/content/comparisons";
import { formatDate } from "@/lib/format-date";
import { marketingHead, publicPage } from "@/lib/page-head";
import { faqPageData } from "@/lib/structured-data";

export const Route = createFileRoute("/compare/$slug")({
  component: Compare,
  head: ({ params }) => {
    const entry = comparison(params.slug);
    return entry
      ? marketingHead({
          description: entry.description,
          path: `/compare/${entry.slug}`,
          structuredData: [faqPageData(entry.faq)],
          title: entry.title,
        })
      : {};
  },
  loader: ({ params }) => {
    if (!comparison(params.slug)) {
      throw notFound();
    }
  },
});

const link = "underline underline-offset-4";

function Compare() {
  const entry = comparison(Route.useParams().slug);
  if (!entry) {
    return null;
  }
  const others = COMPARISONS.filter((other) => other.slug !== entry.slug);
  return (
    <MarketingPage
      lede={entry.verdict.map((paragraph, index) => (
        <p
          className={index > 0 ? "text-muted-foreground" : undefined}
          key={paragraph}
        >
          {paragraph}
        </p>
      ))}
      title={entry.title}
      updated={publicPage(`/compare/${entry.slug}`).updated}
    >
      <Section id="at-a-glance" title="At a glance">
        <ComparisonTable comparison={entry} />
      </Section>

      <div className="grid gap-10 sm:grid-cols-2 sm:gap-8">
        <ChooseList
          items={entry.chooseThem}
          title={`Choose ${entry.name} if`}
        />
        <ChooseList items={entry.chooseUs} title="Choose Rooted Russian if" />
      </div>

      <Section id="studying" title="What studying looks like">
        <p>
          Each round is a short deck of cards: reviews that are due, then a few
          new words near your level. Every word shows its stress and its root
          family, so <span lang="ru">вы́ход</span> (exit) arrives next to{" "}
          <span lang="ru">вход</span> (entrance) and{" "}
          <span lang="ru">перехо́д</span> (crossing).
        </p>
      </Section>
      <AppScreens />
      <div className="-mx-4 sm:-mx-6">
        <RootFamily />
      </div>

      <Section id="questions" title="Questions">
        <FaqList items={entry.faq} />
      </Section>

      <Section id="sources" title="Sources">
        <p className="text-muted-foreground text-sm">
          Facts about {entry.name} were checked on {formatDate(entry.checked)}{" "}
          against these pages. Prices and features change; if something here is
          out of date, the linked page is the one to trust.
        </p>
        <ul className="grid gap-1 text-sm">
          {entry.sources.map((source) => (
            <li key={source.url}>
              <a
                className={link}
                href={source.url}
                rel="noopener nofollow"
                target="_blank"
              >
                {source.label}
              </a>
            </li>
          ))}
        </ul>
      </Section>

      <nav aria-labelledby="more-comparisons" className="grid gap-3">
        <h2 className="text-lg font-semibold" id="more-comparisons">
          More comparisons
        </h2>
        <ul className="grid gap-1">
          {others.map((other) => (
            <li key={other.slug}>
              <Link
                className={link}
                params={{ slug: other.slug }}
                to="/compare/$slug"
              >
                {other.title}
              </Link>
            </li>
          ))}
          <li>
            <Link className={link} to="/best-russian-vocabulary-apps">
              The best apps for learning Russian vocabulary
            </Link>
          </li>
        </ul>
      </nav>
    </MarketingPage>
  );
}

function ChooseList({ items, title }: { items: string[]; title: string }) {
  return (
    <section className="border-primary/35 grid content-start gap-3 border-l pl-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="grid list-disc gap-2 pl-5 leading-relaxed">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
