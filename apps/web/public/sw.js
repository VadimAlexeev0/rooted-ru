// The service worker (plan step 12): it keeps the app's pages and scripts
// so a learner with offline study on can open Today and study from the
// pack without a connection. Pages come from the network whenever it
// answers; the copy kept is used only offline. A kept page replays its own
// headers, so its CSP nonce still matches its inline scripts. Scripts and
// styles are content-hashed, so a kept copy never goes stale. Public pages
// and the API are left alone.

(() => {
  const PAGES = "pages-v1";
  const ASSETS = "assets-v1";
  /** Kept on install, with the scripts they load, so the study page opens. */
  const SHELLS = ["/today", "/study"];
  /** The signed-in app's pages; everything else goes straight to the network. */
  const APP =
    /^\/(?:today|study|settings|progress|words|practice|sets|alphabet|onboarding)(?:\/|$)/u;
  const ASSET_URL = /(?:src|href)="(?<url>\/assets\/[^"]+)"/gu;
  const ASSET_LIMIT = 400;

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the IIFE keeps it out of the worker's globals
  const cacheable = (response) =>
    response.ok && response.type === "basic" && !response.redirected;

  const assetsIn = (html) => [
    ...new Set([...html.matchAll(ASSET_URL)].map((m) => m.groups.url)),
  ];

  /** Fetches and keeps one asset unless it's kept already; true if fetched. */
  const keepAsset = async (assets, url) => {
    if (await assets.match(url)) {
      return false;
    }
    try {
      const response = await fetch(url);
      if (cacheable(response)) {
        await assets.put(url, response);
      }
    } catch {
      // Kept next time.
    }
    return true;
  };

  /** Keeps a page and every script and style it names; how many were new. */
  const keepPage = async (path, response) => {
    const html = await response.clone().text();
    const pages = await caches.open(PAGES);
    await pages.put(path, response);
    const assets = await caches.open(ASSETS);
    const fetched = await Promise.all(
      assetsIn(html).map((url) => keepAsset(assets, url))
    );
    return fetched.filter(Boolean).length;
  };

  const keepShell = async (path) => {
    try {
      const response = await fetch(path, { credentials: "same-origin" });
      if (cacheable(response)) {
        await keepPage(path, response);
      }
    } catch {
      // Offline at install: the next page load tries again.
    }
  };

  /** Fetches and keeps the shells, after install or a new build. */
  const keepShells = () => Promise.all(SHELLS.map(keepShell));

  /** Drops the oldest assets once there are too many (old builds). */
  const trimAssets = async () => {
    const assets = await caches.open(ASSETS);
    const keys = await assets.keys();
    const old = keys.slice(0, Math.max(0, keys.length - ASSET_LIMIT));
    await Promise.all(old.map((key) => assets.delete(key)));
  };

  /** After a page loads: a shell naming new scripts means a new build. */
  const afterPage = async (path, response) => {
    const fresh = await keepPage(path, response);
    if (fresh > 0 && SHELLS.includes(path)) {
      // The study page's scripts then match Today's.
      await keepShells();
      await trimAssets();
    }
  };

  const page = async (event, path) => {
    try {
      const response = await fetch(event.request);
      if (cacheable(response)) {
        event.waitUntil(afterPage(path, response.clone()));
      }
      return response;
    } catch (error) {
      const pages = await caches.open(PAGES);
      const kept = (await pages.match(path)) ?? (await pages.match("/today"));
      if (kept) {
        return kept;
      }
      throw error;
    }
  };

  const asset = async (event) => {
    const assets = await caches.open(ASSETS);
    const kept = await assets.match(event.request);
    if (kept) {
      return kept;
    }
    const response = await fetch(event.request);
    if (cacheable(response)) {
      event.waitUntil(assets.put(event.request, response.clone()));
    }
    return response;
  };

  const install = async () => {
    await keepShells();
    await self.skipWaiting();
  };

  const activate = async () => {
    const keys = await caches.keys();
    const old = keys.filter((key) => key !== PAGES && key !== ASSETS);
    await Promise.all(old.map((key) => caches.delete(key)));
    await self.clients.claim();
  };

  self.addEventListener("install", (event) => {
    event.waitUntil(install());
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(activate());
  });

  self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET") {
      return;
    }
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {
      return;
    }
    if (request.mode === "navigate" && APP.test(url.pathname)) {
      event.respondWith(page(event, url.pathname));
    } else if (url.pathname.startsWith("/assets/")) {
      event.respondWith(asset(event));
    }
  });
})();
