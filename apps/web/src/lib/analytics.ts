import { createAnalytics, noAnalytics } from "@rooted-ru/analytics";
import type { Analytics } from "@rooted-ru/analytics";
import type { PostHog } from "posthog-js";

import { ENV } from "../env.public";

let instance: Analytics | null = null;

/**
 * PostHog on the web. Off (a no-op) during SSR and in builds without
 * VITE_POSTHOG_KEY; otherwise the SDK loads on first use, so it never sits
 * in the main bundle. It keeps its ids in memory only: no cookie and nothing
 * in localStorage, so there is nothing to ask consent for.
 */
export function analytics(): Analytics {
  if (instance) {
    return instance;
  }
  const key = ENV.VITE_POSTHOG_KEY;
  if (typeof window === "undefined" || !key) {
    return noAnalytics;
  }
  const load = async (): Promise<PostHog> => {
    const { posthog } = await import("posthog-js");
    posthog.init(key, {
      api_host: ENV.VITE_POSTHOG_HOST,
      autocapture: false,
      // Uncaught errors and unhandled rejections go to PostHog error tracking.
      capture_exceptions: true,
      capture_pageview: "history_change",
      disable_session_recording: true,
      persistence: "memory",
    });
    return posthog;
  };
  const client = load();
  const run = async (task: (posthog: PostHog) => void) => {
    try {
      task(await client);
    } catch {
      // Analytics is best effort.
    }
  };
  instance = createAnalytics({
    capture: (event, properties) => {
      void run((posthog) => posthog.capture(event, properties));
    },
    captureException: (error, properties) => {
      void run((posthog) => posthog.captureException(error, properties));
    },
    identify: (id, properties) => {
      void run((posthog) => posthog.identify(id, properties));
    },
    reset: () => {
      void run((posthog) => posthog.reset());
    },
  });
  return instance;
}
