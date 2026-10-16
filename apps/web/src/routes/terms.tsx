import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/welcome/legal-page";
import type { LegalSection } from "@/components/welcome/legal-page";
import { SITE_URL } from "@/lib/site";

const DESCRIPTION =
  "The terms for using Rooted Russian: your account, fair use, the word content, Premium and what happens if something goes wrong.";

export const Route = createFileRoute("/terms")({
  component: Terms,
  head: () => ({
    links: [{ href: `${SITE_URL}/terms`, rel: "canonical" }],
    meta: [
      { title: "Terms · Rooted Russian" },
      { content: "Terms · Rooted Russian", property: "og:title" },
      { content: DESCRIPTION, property: "og:description" },
      { content: DESCRIPTION, name: "description" },
    ],
  }),
});

const CONTACT = "hello@rootedrussian.com";

const SECTIONS: LegalSection[] = [
  {
    body: [
      "Rooted Russian is an app for learning Russian vocabulary with spaced repetition, on the web and on phones. Using it, as a guest or with an account, means you agree to these terms and to the privacy policy.",
    ],
    title: "These terms",
  },
  {
    body: [
      "You can study as a guest, without an account. A guest’s progress lives on one browser or phone until it is saved to an account.",
      "An account is for one person. Keep your password to yourself; you are responsible for what happens under your account. If you think someone else has used it, reset your password, which signs out every other device.",
      "You need to be 13 or older to use Rooted Russian.",
    ],
    title: "Your account",
  },
  {
    body: [
      "Use Rooted Russian to learn. Please don’t copy the word database in bulk, access the service with scripts or bots, try to get around limits or Premium, interfere with how it runs, or send reports that are abusive or misleading.",
      "We may suspend or close an account that does these things. Where we can, we’ll tell you first and say why.",
    ],
    title: "Fair use",
  },
  {
    body: [
      "Words, forms and meanings come from Wiktionary contributors, and example sentences from Tatoeba contributors, under the licences listed on the Sources page. Some short meanings and usage notes are drafted with the help of an AI model, and mistakes can slip through. If you find one, report it from the word’s page and we’ll fix it.",
      "Rooted Russian is a study aid. Don’t rely on it alone where a mistranslation could cause harm, such as legal or medical documents.",
      "The app’s design, code and our own writing belong to Rooted Russian. The open content keeps its original licence.",
    ],
    title: "The words and sentences",
  },
  {
    body: [
      "Rooted Russian Premium isn’t on sale yet, and every feature is open to everyone for now. Before Premium goes on sale, these terms will set out its price, how it renews, how to cancel and how refunds work.",
    ],
    title: "Premium",
  },
  {
    body: [
      "We work to keep Rooted Russian running and your progress safe, but we can’t promise it will always be available or free of errors. We may change or remove features. If we make a change that takes away something you’ve paid for, we’ll tell you in advance.",
      "We are responsible for loss you suffer that is a foreseeable result of us breaking these terms or not taking reasonable care. We aren’t responsible for loss that wasn’t foreseeable, or for business losses. Nothing here limits your rights as a consumer, or any liability that the law doesn’t allow us to limit.",
    ],
    title: "If something goes wrong",
  },
  {
    body: [
      "You can stop at any time. Delete account, in Settings, removes your account and all of your study at once.",
      "If we change these terms, the date at the top changes. For a change that matters, we’ll tell signed-in learners in the app before it applies.",
      "These terms are governed by the law of England and Wales. If you live elsewhere in the UK or in the EU, you keep the protections of your local consumer law and can bring a claim in your local courts.",
      `Questions about these terms: ${CONTACT}.`,
    ],
    title: "Ending, changes and the law",
  },
];

/** The terms of service: plain language, matching how the app works today. */
function Terms() {
  return (
    <LegalPage
      intro="The terms for using Rooted Russian. Last updated 16 October 2026."
      sections={SECTIONS}
      title="Terms"
    />
  );
}
