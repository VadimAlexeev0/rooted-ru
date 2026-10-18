// App store listings. Paste each URL here once the app is live in that
// store; until then its badge shows, disabled.

export const STORE_LINKS: {
  appStore: string | null;
  googlePlay: string | null;
} = {
  appStore: null,
  googlePlay: null,
};

/** True once either app is in its store, so copy can mention the apps. */
export const APPS_LIVE = Boolean(
  STORE_LINKS.appStore ?? STORE_LINKS.googlePlay
);
