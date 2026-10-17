// schema.org structured data (JSON-LD) for search engines and AI
// assistants. Each builder returns a `head()` script entry.

import { PLANS, TRIAL_DAYS } from "@rooted-ru/client/billing/plans";

import { SITE_URL } from "./site";

const ORGANIZATION_ID = `${SITE_URL}/#organization`;

/** A `<script type="application/ld+json">` for a route's `head().scripts`. */
export function jsonLd(data: Record<string, unknown>) {
  return {
    // `<` can't close the script tag early if it's escaped.
    children: JSON.stringify({
      "@context": "https://schema.org",
      ...data,
    }).replaceAll("<", "\\u003c"),
    type: "application/ld+json",
  };
}

/** The publisher and the site, on every page. */
export const siteJsonLd = jsonLd({
  "@graph": [
    {
      "@id": ORGANIZATION_ID,
      "@type": "Organization",
      logo: `${SITE_URL}/favicon.svg`,
      name: "Rooted Russian",
      url: `${SITE_URL}/`,
    },
    {
      "@type": "WebSite",
      inLanguage: "en",
      name: "Rooted Russian",
      publisher: { "@id": ORGANIZATION_ID },
      url: `${SITE_URL}/`,
    },
  ],
});

/** "£4.99" → "4.99" */
const amount = (price: string) => price.replaceAll(/[^\d.]/gu, "");

/** The app itself, with the free core and both Premium plans. */
export const appJsonLd = jsonLd({
  "@type": "SoftwareApplication",
  applicationCategory: "EducationalApplication",
  description:
    "Rooted Russian teaches Russian vocabulary with spaced repetition: the most common words first, with stress marks and audio, grouped by root.",
  inLanguage: "en",
  name: "Rooted Russian",
  offers: [
    {
      "@type": "Offer",
      description:
        "Unlimited reviews and new words, search, word detail and audio.",
      name: "Free",
      price: "0",
      priceCurrency: "GBP",
    },
    ...Object.values(PLANS).map((plan) => ({
      "@type": "Offer",
      description: `All Explore sets, practice games, typing and listening. ${TRIAL_DAYS}-day free trial.`,
      name: `Premium, ${plan.period === "year" ? "yearly" : "monthly"}`,
      price: amount(plan.price),
      priceCurrency: "GBP",
    })),
  ],
  operatingSystem: "Web, iOS, Android",
  publisher: { "@id": ORGANIZATION_ID },
  url: `${SITE_URL}/`,
});

/** Who writes the marketing pages. */
export const AUTHOR = {
  "@type": "Person",
  jobTitle: "Founder",
  name: "Vadim Alexeev",
  worksFor: { "@id": ORGANIZATION_ID },
};

/** A marketing page as an article, with its author and dates. */
export function articleJsonLd({
  description,
  image,
  modified,
  published,
  title,
  url,
}: {
  description: string;
  image: string;
  modified: string;
  published: string;
  title: string;
  url: string;
}) {
  return jsonLd({
    "@type": "Article",
    author: AUTHOR,
    dateModified: modified,
    datePublished: published,
    description,
    headline: title,
    image,
    inLanguage: "en",
    mainEntityOfPage: url,
    publisher: { "@id": ORGANIZATION_ID },
  });
}

export interface FaqItem {
  question: string;
  /** Plain-text paragraphs. */
  answer: string[];
}

/** FAQPage data for `marketingHead`'s `structuredData`. */
export function faqPageData(items: readonly FaqItem[]) {
  return {
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      acceptedAnswer: { "@type": "Answer", text: item.answer.join(" ") },
      name: item.question,
    })),
  };
}
