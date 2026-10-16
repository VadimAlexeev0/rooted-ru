import { createAnalytics, noAnalytics } from "@rooted-ru/analytics";
import type { Analytics } from "@rooted-ru/analytics";
import PostHog from "posthog-react-native";

import { ENV } from "../src/env";

/**
 * PostHog on native, or a no-op in builds without EXPO_PUBLIC_POSTHOG_KEY.
 * Screens are tracked by route (trackScreen), so no autocapture. Nothing is
 * written to the device: ids and the event queue live in memory, as on the
 * web. Session replay needs a native module Expo Go can't load, so it waits
 * for the development build.
 */
const key = ENV.EXPO_PUBLIC_POSTHOG_KEY;
const client = key
  ? new PostHog(key, {
      // App opened, backgrounded, installed and updated.
      captureAppLifecycleEvents: true,
      // Uncaught errors and unhandled rejections go to error tracking.
      errorTracking: {
        autocapture: { uncaughtExceptions: true, unhandledRejections: true },
      },
      host: ENV.EXPO_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com",
      persistence: "memory",
    })
  : null;

function start(): Analytics {
  if (!client) {
    return noAnalytics;
  }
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

/** Records a screen view, named by its route ("/words/[slug]"). */
export function trackScreen(route: string) {
  try {
    void client?.screen(route);
  } catch {
    // Analytics is best effort.
  }
}
