import { Link, createFileRoute, notFound } from "@tanstack/react-router";

import { FaqList } from "@/components/marketing/faq-list";
import { MarketingPage, Section } from "@/components/marketing/marketing-page";
import { comparison } from "@/content/comparisons";
import { GUIDES, guide } from "@/content/guides";
import { marketingHead, publicPage } from "@/lib/page-head";
import { faqPageData } from "@/lib/structured-data";

export const Route = createFileRoute("/learn/$slug")({
  component: Guide,
  head: ({ params }) => {
    const entry = guide(params.slug);
    return entry
      ? marketingHead({
          description: entry.description,
          path: `/learn/${entry.slug}`,
          structuredData: [faqPageData(entry.faq)],
          title: entry.title,
        })
      : {};
  },
  loader: ({ params }) => {
    if (!guide(params.slug)) {
      throw notFound();
    }
  },
});

const link = "underline underline-offset-4";

function Guide() {
  const entry = guide(Route.useParams().slug);
  if (!entry) {
    return null;
  }
  const others = GUIDES.filter((other) => other.slug !== entry.slug);
  return (
    <MarketingPage
      lede={entry.lede.map((paragraph, index) => (
        <p
          className={index > 0 ? "text-muted-foreground" : undefined}
          key={paragraph}
        >
          {paragraph}
        </p>
      ))}
      title={entry.title}
      updated={publicPage(`/learn/${entry.slug}`).updated}
    >
      {entry.sections.map((section) => (
        <Section id={section.id} key={section.id} title={section.title}>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </Section>
      ))}

      <Section
        id="how-rooted-russian-helps"
        title="How Rooted Russian handles it"
      >
        <ul className="grid list-disc gap-2 pl-5">
          {entry.solution.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>

      <Section id="limits" title="What it doesn’t do">
        <p>{entry.limits}</p>
      </Section>

      <Section id="questions" title="Questions">
        <FaqList items={entry.faq} />
      </Section>

      {entry.sources ? (
        <Section id="sources" title="Sources">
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
      ) : null}

      <nav aria-labelledby="read-next" className="grid gap-3">
        <h2 className="text-lg font-semibold" id="read-next">
          Read next
        </h2>
        <ul className="grid gap-1">
          {entry.wordList ? (
            <li>
              <Link className={link} to="/most-common-russian-words">
                The 1,000 most common Russian words
              </Link>
            </li>
          ) : null}
          {entry.compare.map((slug) => (
            <li key={slug}>
              <Link className={link} params={{ slug }} to="/compare/$slug">
                {comparison(slug)?.title ?? slug}
              </Link>
            </li>
          ))}
          {others.map((other) => (
            <li key={other.slug}>
              <Link
                className={link}
                params={{ slug: other.slug }}
                to="/learn/$slug"
              >
                {other.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </MarketingPage>
  );
}
