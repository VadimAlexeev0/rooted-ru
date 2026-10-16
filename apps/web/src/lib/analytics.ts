import { createAnalytics, noAnalytics } from "@rooted-ru/analytics";
import type { Analytics } from "@rooted-ru/analytics";
import type { PostHog } from "posthog-js";

import { ENV } from "../env.public";

let instance: Analytics | null = null;
let loaded: Promise<PostHog> | null = null;

/** Whether the learner allowed recordings and a remembered device. */
export type AnalyticsConsent = "granted" | "denied";

const CONSENT_KEY = "rr-analytics-consent";

/** True when this build sends analytics at all (a PostHog key is set). */
export const analyticsEnabled = () =>
  typeof window !== "undefined" && Boolean(ENV.VITE_POSTHOG_KEY);

const listeners = new Set<() => void>();

/** For useSyncExternalStore: re-reads the choice when it changes. */
export function subscribeConsent(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The saved choice, or null before the learner has made one. */
export function analyticsConsent(): AnalyticsConsent | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

// What runs only with consent: a persistent id, session replay (every input
// masked), click autocapture, heatmaps, dead clicks and web vitals. Without
// it PostHog keeps ids in memory and counts the app's own events only.
const fullConfig = {
  autocapture: true,
  capture_dead_clicks: true,
  capture_pageleave: true,
  capture_performance: { network_timing: true, web_vitals: true },
  disable_session_recording: false,
  enable_heatmaps: true,
  persistence: "localStorage+cookie",
} as const;

const minimalConfig = {
  autocapture: false,
  capture_dead_clicks: false,
  capture_pageleave: false,
  capture_performance: false,
  disable_session_recording: true,
  enable_heatmaps: false,
  persistence: "memory",
} as const;

/** Removes what PostHog's full mode kept in cookies and localStorage. */
function forgetDevice() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("ph_")) {
        localStorage.removeItem(key);
      }
    }
    const host = window.location.hostname;
    const parent = host.split(".").slice(-2).join(".");
    for (const cookie of document.cookie.split(";")) {
      const name = cookie.split("=")[0]?.trim() ?? "";
      if (name.startsWith("ph_")) {
        for (const domain of [host, `.${parent}`]) {
          // oxlint-disable-next-line unicorn/no-document-cookie -- expiring PostHog's own cookie
          document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${domain}`;
        }
      }
    }
  } catch {
    // Nothing to clear.
  }
}

/** What the consent prompt and Settings show: hidden on the server. */
export function consentSnapshot(): "unasked" | AnalyticsConsent | "off" {
  if (!analyticsEnabled()) {
    return "off";
  }
  return analyticsConsent() ?? "unasked";
}

export const serverConsentSnapshot = () => "off" as const;

/** Saves the choice and applies it to the running SDK at once. */
export async function setAnalyticsConsent(consent: AnalyticsConsent) {
  try {
    localStorage.setItem(CONSENT_KEY, consent);
  } catch {
    // Private mode: the choice isn't kept.
  }
  for (const listener of listeners) {
    listener();
  }
  if (!loaded) {
    return;
  }
  try {
    const posthog = await loaded;
    if (consent === "granted") {
      posthog.set_config(fullConfig);
      posthog.startSessionRecording();
    } else {
      posthog.stopSessionRecording();
      posthog.set_config(minimalConfig);
      forgetDevice();
    }
  } catch {
    // Analytics is best effort.
  }
}

/**
 * PostHog on the web. Off (a no-op) during SSR and in builds without
 * VITE_POSTHOG_KEY; otherwise the SDK loads on first use, so it never sits
 * in the main bundle. Until the learner allows it (the consent prompt or
 * Settings), it stores nothing on the device and records nothing.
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
    const granted = analyticsConsent() === "granted";
    posthog.init(key, {
      api_host: ENV.VITE_POSTHOG_HOST,
      // Uncaught errors and unhandled rejections go to PostHog error tracking.
      capture_exceptions: true,
      capture_pageview: "history_change",
      session_recording: {
        // Passwords, emails and typed answers never leave the browser.
        maskAllInputs: true,
      },
      ...(granted ? fullConfig : minimalConfig),
    });
    return posthog;
  };
  loaded = load();
  const client = loaded;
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
