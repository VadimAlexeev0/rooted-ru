import {
  createOfflineStudyClient,
  createOfflineStore,
} from "@rooted-ru/client/offline/store";
import { File, Paths } from "expo-file-system";

import { newSessionId } from "./session-id";

// Offline study (plan step 11): the pack and the rounds studied without a
// connection, in a file in the app's documents. Rounds run through the
// same study screen with the offline client, and sync when back online.

const file = () => new File(Paths.document, "offline-study.json");

export const offlineStore = createOfflineStore({
  read: async () => {
    const f = file();
    return f.exists ? await f.text() : null;
  },
  write: (value) => {
    const f = file();
    if (value === null) {
      if (f.exists) {
        f.delete();
      }
    } else {
      f.write(value);
    }
    return Promise.resolve();
  },
});

export const offlineClient = createOfflineStudyClient(offlineStore);

/** The study route for a round on the device. */
export const offlineRound = (id: string = newSessionId()) =>
  ({ params: { id, offline: "1" }, pathname: "/study" }) as const;
