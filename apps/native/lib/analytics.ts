import { createAnalytics, noAnalytics } from "@rooted-ru/analytics";
import type { Analytics } from "@rooted-ru/analytics";
import * as SecureStore from "expo-secure-store";
import PostHog from "posthog-react-native";

import { ENV } from "../src/env";

/**
 * PostHog on native, or a no-op in builds without EXPO_PUBLIC_POSTHOG_KEY.
 * Screens are tracked by route (trackScreen), so no autocapture. Nothing is
 * written to the device: ids and the event queue live in memory, as on the
 * web. Session replay needs a native module Expo Go can't load, so it waits
 * for the development build.
 *
 * Settings can turn it off. The client starts opted out and opts in once
 * the stored choice is read, so nothing leaves the phone of a learner who
 * said no, not even the app-opened event.
 */
const key = ENV.EXPO_PUBLIC_POSTHOG_KEY;
const client = key
  ? new PostHog(key, {
      // App opened, backgrounded, installed and updated.
      captureAppLifecycleEvents: true,
      defaultOptIn: false,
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

const OFF_KEY = "rootedrussian.analytics-off";

/** Whether this build sends analytics at all (a key is set). */
export const analyticsAvailable = client !== null;

/** Whether the learner turned analytics off on this device. */
export async function analyticsOff(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(OFF_KEY)) === "1";
  } catch {
    return false;
  }
}

/** At launch: opts in unless the learner said no. */
export async function restoreAnalyticsChoice(): Promise<void> {
  if (client && !(await analyticsOff())) {
    await client.optIn();
  }
}

/** The Settings switch. */
export async function setAnalyticsOn(on: boolean): Promise<void> {
  if (on) {
    await SecureStore.deleteItemAsync(OFF_KEY);
    await client?.optIn();
  } else {
    await SecureStore.setItemAsync(OFF_KEY, "1");
    await client?.optOut();
  }
}
