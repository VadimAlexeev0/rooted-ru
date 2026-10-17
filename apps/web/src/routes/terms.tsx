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
      "Rooted Russian is an app for learning Russian vocabulary with spaced repetition, on the web and on phones. Using it means you agree to these terms and to the privacy policy.",
    ],
    title: "These terms",
  },
  {
    body: [
      "You need an account to study, so your progress is kept on every device you sign in on.",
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
      "Reviews and new words are free, with no limit. Rooted Premium adds the practice games, every Explore set, and Type and Listen cards. It costs £4.99 a month or £39.99 a year, VAT included.",
      "A new subscriber gets a 7-day free trial. If you cancel before it ends, you aren’t charged. Otherwise the subscription starts when the trial ends and renews each month or year until you cancel.",
      "Cancel any time: in Settings, under Premium, on the web, or in your App Store or Google Play subscriptions on a phone. Premium stays on until the end of the period you’ve paid for, and you won’t be charged again.",
      "On the web, Premium is sold through Stripe Managed Payments. Stripe’s reseller is the seller of record: it takes the payment, handles VAT and is named on your receipt. In the apps, Apple or Google sell it under their own terms.",
      "If something goes wrong with a payment, or you didn’t mean to subscribe, write to us within 14 days of the charge and we’ll refund it. This doesn’t affect your rights under consumer law. Purchases in the apps are refunded by Apple or Google.",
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
      intro="The terms for using Rooted Russian. Last updated 17 October 2026."
      sections={SECTIONS}
      title="Terms"
    />
  );
}
