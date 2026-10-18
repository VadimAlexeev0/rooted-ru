import {
  createOfflineStore,
  createOfflineStudyClient,
} from "@rooted-ru/client/offline/store";

// Offline study on the web (plan step 12): the pack and the rounds studied
// without a connection, in localStorage. The service worker (public/sw.js)
// keeps the app's pages and scripts, so the study page opens offline.

const KEY = "rooted-ru.offline";

export const offlineStore = createOfflineStore({
  read: () => {
    try {
      return Promise.resolve(localStorage.getItem(KEY));
    } catch {
      return Promise.resolve(null);
    }
  },
  write: (value) => {
    if (value === null) {
      localStorage.removeItem(KEY);
    } else {
      // Throws when storage is full or blocked; the store keeps it in memory.
      localStorage.setItem(KEY, value);
    }
    return Promise.resolve();
  },
});

export const offlineClient = createOfflineStudyClient(offlineStore);

/** The study page's search for a round in this browser. */
export const offlineRound = (id: string = crypto.randomUUID()) => ({
  id,
  offline: true as const,
});
