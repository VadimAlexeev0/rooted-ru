import { createAnalytics, noAnalytics } from "@rooted-ru/analytics";
import type { Analytics } from "@rooted-ru/analytics";
import PostHog from "posthog-react-native";

import { ENV } from "../src/env";

/**
 * PostHog on native, or a no-op in builds without EXPO_PUBLIC_POSTHOG_KEY.
 * Screens are tracked by hand, so no autocapture. Nothing is written to the
 * device: ids and the event queue live in memory, as on the web.
 */
function start(): Analytics {
  const key = ENV.EXPO_PUBLIC_POSTHOG_KEY;
  if (!key) {
    return noAnalytics;
  }
  const client = new PostHog(key, {
    // Uncaught errors and unhandled rejections go to PostHog error tracking.
    errorTracking: {
      autocapture: { uncaughtExceptions: true, unhandledRejections: true },
    },
    host: ENV.EXPO_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com",
    persistence: "memory",
  });
  return createAnalytics({
    capture: (event, properties) => {
      void client.capture(event, properties as never);
    },
    captureException: (error, properties) =>
      client.captureException(error, properties as never),
    identify: (id, properties) => client.identify(id, properties as never),
    reset: () => client.reset(),
  });
}

export const analytics = start();
