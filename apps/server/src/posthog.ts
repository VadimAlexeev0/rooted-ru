import type { AnalyticsEraser } from "@rooted-ru/api/context";

import { ENV } from "./env.server";

// Deleting an account deletes the learner's PostHog person and events too
// (UK GDPR art. 17). PostHog's private API needs a personal key with
// person:write; stages without one leave analytics to PostHog's retention.

/** The project lives in PostHog's EU cloud (VITE_POSTHOG_HOST). */
const API = "https://eu.posthog.com";

interface PersonsPage {
  results?: { id: string }[];
}

export function posthogEraser(): AnalyticsEraser | null {
  const env = ENV as {
    POSTHOG_PERSONAL_API_KEY?: string;
    POSTHOG_PROJECT_ID?: string;
  };
  const key = env.POSTHOG_PERSONAL_API_KEY;
  const project = env.POSTHOG_PROJECT_ID;
  if (!(key && project)) {
    return null;
  }
  const headers = { Authorization: `Bearer ${key}` };
  const persons = `${API}/api/projects/${encodeURIComponent(project)}/persons`;
  return {
    async forget(userId) {
      const found = await fetch(
        `${persons}/?distinct_id=${encodeURIComponent(userId)}`,
        { headers }
      );
      if (!found.ok) {
        throw new Error(`PostHog person lookup: ${found.status}`);
      }
      const page = (await found.json()) as PersonsPage;
      for (const person of page.results ?? []) {
        // oxlint-disable-next-line no-await-in-loop -- one person, rarely more
        const gone = await fetch(
          `${persons}/${encodeURIComponent(person.id)}/?delete_events=true`,
          { headers, method: "DELETE" }
        );
        if (!gone.ok) {
          throw new Error(`PostHog person delete: ${gone.status}`);
        }
      }
    },
  };
}
