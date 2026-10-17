import { createFileRoute } from "@tanstack/react-router";

import { FaqList } from "@/components/marketing/faq-list";
import { MarketingPage } from "@/components/marketing/marketing-page";
import { FAQ } from "@/content/faq";
import { marketingHead, publicPage } from "@/lib/page-head";
import { faqPageData } from "@/lib/structured-data";

const PATH = "/faq";
const TITLE = "Rooted Russian questions and answers";
const DESCRIPTION =
  "What Rooted Russian teaches, what it costs, which devices it runs on, and why it starts with vocabulary rather than grammar.";

export const Route = createFileRoute("/faq")({
  component: Faq,
  head: () =>
    marketingHead({
      description: DESCRIPTION,
      path: PATH,
      structuredData: [faqPageData(FAQ)],
      title: TITLE,
    }),
});

function Faq() {
  return (
    <MarketingPage
      lede={
        <p>
          Rooted Russian is a Russian vocabulary app for English speakers. It
          teaches about 5,000 of the most common Russian words with spaced
          repetition. Studying is free; Premium adds extras.
        </p>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <FaqList headingLevel="h2" items={FAQ} />
    </MarketingPage>
  );
}
