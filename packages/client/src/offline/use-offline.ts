import { useEffect, useSyncExternalStore } from "react";

import type { AppRouterClient } from "../api";
import type { OfflineData } from "./round";
import { packStale, refreshPack, syncOffline } from "./store";
import type { OfflineStore } from "./store";

// The device's offline data for screens, and the sync that runs whenever
// the device is online: rounds studied offline go up, then a fresh pack
// comes down once the one on the device is getting old.

/** A pack this old is replaced the next time the device is online. */
const REFRESH_MS = 12 * 60 * 60 * 1000;

/** The offline data, live; null until it has been read once. */
export function useOfflineData(store: OfflineStore): OfflineData | null {
  const data = useSyncExternalStore(store.subscribe, store.peek, () => null);
  useEffect(() => {
    void store.read();
  }, [store]);
  return data;
}

/**
 * While `active` (online, on a screen in view): sends rounds studied
 * offline (then `onSynced`, so screens refresh), and keeps the pack fresh
 * while offline study is on. It runs each time `active` turns true, so a
 * round studied online replaces the pack when the learner is back.
 */
export function useOfflineSync({
  active,
  client,
  onSynced,
  store,
}: {
  active: boolean;
  client: AppRouterClient;
  onSynced: () => void;
  store: OfflineStore;
}) {
  useEffect(() => {
    if (!active) {
      return;
    }
    let alive = true;
    const run = async () => {
      try {
        const sent = await syncOffline(client, store);
        if (sent > 0 && alive) {
          onSynced();
        }
        const data = await store.read();
        if (
          data.pack &&
          (sent > 0 || packStale(data, new Date(), REFRESH_MS))
        ) {
          await refreshPack(client, store);
        }
      } catch {
        // Next time the device is online.
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [active, client, onSynced, store]);
}
