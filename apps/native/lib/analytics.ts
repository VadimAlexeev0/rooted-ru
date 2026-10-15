import { createAnalytics, noAnalytics } from "@rooted-ru/analytics";
import type { Analytics } from "@rooted-ru/analytics";
import PostHog from "posthog-react-native";

import { ENV } from "../src/env";

/**
 * PostHog on native, or a no-op in builds without EXPO_PUBLIC_POSTHOG_KEY.
 * Screens are tracked by hand, so no autocapture.
 */
function start(): Analytics {
  const key = ENV.EXPO_PUBLIC_POSTHOG_KEY;
  if (!key) {
    return noAnalytics;
  }
  const client = new PostHog(key, {
    host: ENV.EXPO_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com",
  });
  return createAnalytics({
    capture: (event, properties) => {
      void client.capture(event, properties as never);
    },
    identify: (id, properties) => client.identify(id, properties as never),
    reset: () => client.reset(),
  });
}

export const analytics = start();
