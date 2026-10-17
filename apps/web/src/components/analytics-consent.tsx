import { Button } from "@rooted-ru/ui/components/button";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";

import {
  analytics,
  consentSnapshot,
  serverConsentSnapshot,
  setAnalyticsConsent,
  subscribeConsent,
} from "@/lib/analytics";

/**
 * Focused flows with their main button at the bottom of the screen: the
 * prompt waits for the next page rather than cover it.
 */
const QUIET_PATHS = new Set(["/onboarding", "/study"]);

const choose = (granted: boolean) => {
  void setAnalyticsConsent(granted ? "granted" : "denied");
};

/**
 * Asks once whether PostHog may record sessions and remember this device.
 * Until it's answered (or if it's declined), analytics stays cookieless.
 * Settings has the same choice to change later.
 */
export function AnalyticsConsentPrompt() {
  // Starts PostHog on every page, the public ones included, so pageviews
  // (and recordings, once allowed) cover the whole visit.
  useEffect(() => {
    analytics();
  }, []);
  const consent = useSyncExternalStore(
    subscribeConsent,
    consentSnapshot,
    serverConsentSnapshot
  );
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (consent !== "unasked" || QUIET_PATHS.has(path)) {
    return null;
  }
  return (
    <section
      aria-label="Analytics choice"
      className="bg-card text-card-foreground border-border fixed inset-x-4 bottom-4 z-50 mx-auto grid max-w-md gap-3 rounded-2xl border p-4 shadow-lg sm:inset-x-auto sm:right-6 sm:bottom-6"
    >
      <p className="text-[15px]/[22px]">
        May we record how you use Rooted Russian and remember this device? It
        shows us where the app gets confusing. Anything you type is hidden.{" "}
        <a
          className="text-primary underline underline-offset-4"
          href="/privacy"
        >
          Privacy
        </a>
      </p>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => choose(true)}>
          Allow
        </Button>
        <Button
          className="flex-1"
          onClick={() => choose(false)}
          variant="outline"
        >
          No thanks
        </Button>
      </div>
    </section>
  );
}
