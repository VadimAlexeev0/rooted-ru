import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/welcome/legal-page";
import type { LegalSection } from "@/components/welcome/legal-page";
import { SITE_URL } from "@/lib/site";

const DESCRIPTION =
  "What Rooted Russian stores about you, why, who processes it, and how to delete it.";

export const Route = createFileRoute("/privacy")({
  component: Privacy,
  head: () => ({
    links: [{ href: `${SITE_URL}/privacy`, rel: "canonical" }],
    meta: [
      { title: "Privacy · Rooted Russian" },
      { content: "Privacy · Rooted Russian", property: "og:title" },
      { content: DESCRIPTION, property: "og:description" },
      { content: DESCRIPTION, name: "description" },
    ],
  }),
});

const CONTACT = "privacy@rootedrussian.com";

const SECTIONS: LegalSection[] = [
  {
    body: [
      "Your account: your email address, the name you give, and a hashed password.",
      "Your study: every answer you give, each word’s schedule, saved words, your settings and level, and any word reports you send.",
      "Sign-ins: the IP address and browser or device of each signed-in session, so you stay signed in and can see your devices in Settings.",
    ],
    title: "What we store",
  },
  {
    body: [
      "To run the app: schedule your reviews, show your progress and keep your study in step across devices. We don’t sell your data or use it for advertising.",
      "IP addresses are also used briefly to limit repeated sign-in attempts.",
      "Daily reminders on the phone app are set on your device and never sent to us.",
      "Reminder emails are off unless you turn them on, in onboarding or Settings. We then email you at the hour you chose on days you have words to review and haven’t studied. Every one has a link to turn them off.",
    ],
    title: "Why",
  },
  {
    body: [
      "We use PostHog, hosted in the EU, to count general activity in the app, such as rounds finished, so we know what’s working. It’s linked to your account id, never your email, and it’s never sold or used for ads. Errors the app hits are reported too, so we can fix them.",
      "By default this sets no cookies and stores nothing on your device.",
      "If you turn on Help improve Rooted Russian in Settings, PostHog also remembers this browser and sees how screens get used, so we can spot what’s confusing. What you type is never included. It’s off unless you turn it on, and turning it off clears what this browser kept.",
    ],
    title: "Analytics",
  },
  {
    body: [
      "Rooted Premium is bought through the App Store or Google Play (via RevenueCat) or, on the web, through Stripe. They handle your payment details; we only store whether you have Premium and when it ends.",
    ],
    title: "Payments",
  },
  {
    body: [
      "Cloudflare hosts the app and its database, and sends account emails such as password resets, and the reminder emails you turn on. PostHog processes analytics. RevenueCat, Apple, Google and Stripe process payments. Each acts on our instructions under its own data protection terms.",
    ],
    title: "Who processes it",
  },
  {
    body: [
      "Delete account, in Settings, removes your account and all of your study at once. Nothing is kept afterwards apart from short-lived server logs at Cloudflare.",
      "Download my data, in Settings, saves a copy of everything above as a JSON file: your account, settings, every word's schedule, your answers, saved words and reports.",
      `Any question about your data: ${CONTACT}.`,
    ],
    title: "Deleting your data",
  },
  {
    body: [
      "Rooted Russian isn’t meant for children under 13, and we don’t knowingly hold their data.",
    ],
    title: "Children",
  },
];

/** The privacy policy: plain language, matching what the app really stores. */
function Privacy() {
  return (
    <LegalPage
      intro="What Rooted Russian keeps about you, and why. Last updated 18 October 2026."
      sections={SECTIONS}
      title="Privacy"
    />
  );
}
