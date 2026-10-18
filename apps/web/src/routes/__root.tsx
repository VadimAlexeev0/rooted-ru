import { Toaster } from "@rooted-ru/ui/components/sonner";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { ThemeProvider } from "next-themes";

import { AnalyticsStart } from "@/components/analytics-start";
import { LearnerCache } from "@/components/learner-cache";
import { ServiceWorker } from "@/components/service-worker";
import { PALETTE_SCRIPT } from "@/lib/palette";
import { SITE_URL } from "@/lib/site";
import { siteJsonLd } from "@/lib/structured-data";
import type { orpc } from "@/utils/orpc";

import appCss from "../index.css?url";

export interface RouterAppContext {
  orpc: typeof orpc;
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  component: RootDocument,
  head: () => ({
    links: [
      { href: appCss, rel: "stylesheet" },
      { href: "/favicon.svg", rel: "icon", type: "image/svg+xml" },
    ],
    meta: [
      { charSet: "utf-8" },
      { content: "width=device-width, initial-scale=1", name: "viewport" },
      { title: "Rooted Russian" },
      {
        content: "A few minutes a day, and the words stay.",
        name: "description",
      },
      { content: "Rooted Russian", property: "og:site_name" },
      { content: `${SITE_URL}/og.png`, property: "og:image" },
      { content: "summary_large_image", name: "twitter:card" },
      { content: "#f2f4ef", name: "theme-color" },
    ],
    scripts: [siteJsonLd],
  }),
});

function RootDocument() {
  const nonce = useRouter().options.ssr?.nonce;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* Applies a saved palette before first paint. */}
        <script
          // oxlint-disable-next-line react/no-danger -- a fixed, local string
          dangerouslySetInnerHTML={{ __html: PALETTE_SCRIPT }}
          nonce={nonce}
        />
      </head>
      <body>
        {/* Follows the system; settings can override it (design system §8). */}
        <ThemeProvider
          attribute="data-theme"
          defaultTheme="system"
          enableSystem
          nonce={nonce}
        >
          <Outlet />
          <Toaster />
          <LearnerCache />
          <AnalyticsStart />
          <ServiceWorker />
        </ThemeProvider>
        {import.meta.env.DEV ? (
          <>
            <TanStackRouterDevtools position="bottom-left" />
            <ReactQueryDevtools
              buttonPosition="bottom-right"
              position="bottom"
            />
          </>
        ) : null}
        <Scripts />
      </body>
    </html>
  );
}
