import { useEffect } from "react";

/**
 * Registers public/sw.js in production builds, so the app's pages open
 * without a connection (offline study). The dev server's modules change
 * on every edit, so it never registers there.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (import.meta.env.DEV || !("serviceWorker" in navigator)) {
      return;
    }
    const register = async () => {
      try {
        await navigator.serviceWorker.register("/sw.js");
      } catch {
        // Blocked (private mode, a policy): the app just needs a connection.
      }
    };
    void register();
  }, []);
  return null;
}
