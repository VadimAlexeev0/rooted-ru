import { createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "@/components/welcome/site-footer";
import { SiteHeader } from "@/components/welcome/site-header";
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

const SECTIONS: { title: string; body: string[] }[] = [
  {
    body: [
      "Your account: your email address, the name you give, and a hashed password. If you study as a guest, there is only a random id.",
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
    ],
    title: "Why",
  },
  {
    body: [
      "We count what happens in the app, like a finished round or a skipped onboarding, with PostHog, hosted in the EU. Events are tied to your account id, never your email. There are no session recordings and no clicks captured automatically.",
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
      "Cloudflare hosts the app and its database, and sends account emails such as password resets. PostHog processes analytics. RevenueCat, Apple, Google and Stripe process payments. Each acts on our instructions under its own data protection terms.",
    ],
    title: "Who processes it",
  },
  {
    body: [
      "Delete account, in Settings, removes your account and all of your study at once, guests included. Nothing is kept afterwards apart from short-lived server logs at Cloudflare.",
      `You can ask for a copy of your data, or ask any question about it, at ${CONTACT}.`,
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
    <>
      <SiteHeader />
      <div aria-hidden className="bg-primary/40 h-px w-full" />
      <main
        className="mx-auto grid max-w-3xl gap-8 px-4 py-10 sm:px-6"
        id="main"
      >
        <h1 className="font-headword text-[clamp(2rem,5vw,3rem)] leading-[1.1] font-medium tracking-[-0.01em]">
          Privacy
        </h1>
        <p className="text-muted-foreground max-w-xl">
          What Rooted Russian keeps about you, and why. Last updated 16 October
          2026.
        </p>
        {SECTIONS.map((section) => (
          <section
            className="border-primary/35 grid gap-3 border-l pl-6"
            key={section.title}
          >
            <h2 className="text-lg font-semibold">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p className="max-w-2xl leading-relaxed" key={paragraph}>
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
