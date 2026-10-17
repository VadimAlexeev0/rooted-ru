import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

import { PUBLIC_PAGES } from "./src/lib/public-pages";
import { SITE_URL } from "./src/lib/site";
import { staticPageHeaders } from "./static-headers";

export default defineConfig(({ mode }) => {
  const env = {
    ...loadEnv(mode, import.meta.dirname, "VITE_"),
    ...process.env,
  };
  return {
    plugins: [
      tailwindcss(),
      tanstackStart({
        // Public pages that are the same for everyone are rendered at build
        // time and served as static files, and every public page goes in
        // sitemap.xml. The app itself (/_auth) renders in the browser.
        pages: [
          ...PUBLIC_PAGES.map((page) => ({
            path: page.path,
            prerender: { enabled: page.prerender },
            sitemap: { lastmod: page.updated },
          })),
          { path: "/llms.txt", sitemap: { exclude: true } },
        ],
        prerender: {
          autoStaticPathsDiscovery: false,
          // privacy.html, served at /privacy without a trailing slash.
          autoSubfolderIndex: false,
          crawlLinks: false,
          enabled: true,
        },
        sitemap: { host: SITE_URL },
      }),
      viteReact(),
      staticPageHeaders(env),
    ],
    resolve: {
      tsconfigPaths: true,
    },
    server: {
      port: 3001,
    },
  };
});
