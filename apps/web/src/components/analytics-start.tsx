import { useEffect } from "react";

import { analytics } from "@/lib/analytics";

/**
 * Starts PostHog on every page, the public ones included, so pageviews cover
 * the whole visit. Analytics stays cookieless unless the learner turns on
 * "Help improve Rooted Russian" in Settings; nobody is asked up front.
 */
export function AnalyticsStart() {
  useEffect(() => {
    analytics();
  }, []);
  return null;
}
