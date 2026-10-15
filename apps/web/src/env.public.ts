// Alchemy validates deployment inputs with Varlock; Workers use native env bindings.
import type { PublicCoercedEnvSchema } from "./env";

const serverUrl: string | undefined = import.meta.env.VITE_SERVER_URL;

if (!serverUrl) {
  throw new Error("VITE_SERVER_URL is not set");
}

export const ENV = {
  // Optional: analytics stays off without a key.
  VITE_POSTHOG_HOST:
    import.meta.env.VITE_POSTHOG_HOST || "https://eu.i.posthog.com",
  VITE_POSTHOG_KEY: import.meta.env.VITE_POSTHOG_KEY || undefined,
  VITE_SERVER_URL: serverUrl,
} satisfies Pick<
  PublicCoercedEnvSchema,
  "VITE_SERVER_URL" | "VITE_POSTHOG_KEY" | "VITE_POSTHOG_HOST"
>;
