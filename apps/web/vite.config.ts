import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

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
        // Pages that are the same for everyone are rendered at build time
        // and served as static files. The app itself (/_auth) renders in
        // the browser; the other public pages are rendered per request.
        pages: [{ path: "/" }, { path: "/privacy" }, { path: "/terms" }],
        prerender: {
          autoStaticPathsDiscovery: false,
          // privacy.html, served at /privacy without a trailing slash.
          autoSubfolderIndex: false,
          crawlLinks: false,
          enabled: true,
        },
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
