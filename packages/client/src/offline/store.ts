import type { AppRouterClient, StudyClient } from "../api";
import type { OutboxStore } from "../study/outbox";
import { isRetryable } from "../study/outbox";
import {
  answerRound,
  emptyOfflineData,
  findRound,
  roundView,
  startRound,
  syncRound,
  undoRound,
  unsynced,
} from "./round";
import type { OfflineData } from "./round";

// The device's offline data, kept in a file on native (localStorage on
// web), and the study client that runs rounds from it. The client has the
// same calls the study screen makes on the API, so the screen runs an
// offline round without knowing.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

/** JSON with its dates back as Dates. */
const revive = (_key: string, value: unknown) =>
  typeof value === "string" && ISO_DATE.test(value) ? new Date(value) : value;

export function parseOfflineData(raw: string | null): OfflineData {
  if (!raw) {
    return emptyOfflineData();
  }
  try {
    const data = JSON.parse(raw, revive) as Partial<OfflineData>;
    return { ...emptyOfflineData(), ...data };
  } catch {
    return emptyOfflineData();
  }
}

export interface OfflineStore {
  read: () => Promise<OfflineData>;
  /** The data as last read or saved; null before the first read. */
  peek: () => OfflineData | null;
  /** Applies a change and saves it; changes run one after another. */
  update: <T>(
    change: (data: OfflineData) => { data: OfflineData; value: T }
  ) => Promise<T>;
  /** Called after every saved change, for screens that show the data. */
  subscribe: (listener: () => void) => () => void;
}

export function createOfflineStore(storage: OutboxStore): OfflineStore {
  let cached: OfflineData | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };
  const read = async () => {
    if (!cached) {
      try {
        cached = parseOfflineData(await storage.read());
      } catch {
        cached = emptyOfflineData();
      }
      notify();
    }
    return cached;
  };
  const save = async (data: OfflineData) => {
    cached = data;
    const empty = !data.pack && data.rounds.length === 0;
    try {
      await storage.write(empty ? null : JSON.stringify(data));
    } catch {
      // Storage full or blocked: the data lives in memory until it syncs.
    }
    notify();
  };
  return {
    peek: () => cached,
    read: async () => {
      await queue.catch(() => null);
      return read();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update: <T>(
      change: (data: OfflineData) => { data: OfflineData; value: T }
    ) => {
      const run = async () => {
        await queue.catch(() => null);
        const { data, value } = change(await read());
        await save(data);
        return value;
      };
      const result = run();
      queue = result;
      return result;
    },
  };
}

const withPack = (data: OfflineData) => {
  if (!data.pack) {
    throw new Error("no offline pack");
  }
  return data.pack;
};

/** Runs rounds from the device's offline data, at the device's clock. */
export function createOfflineStudyClient(store: OfflineStore): StudyClient {
  return {
    study: {
      answer: (input) =>
        store.update((data) => {
          const { data: next, result } = answerRound(
            data,
            { ...input, attempt: input.attempt ?? 0 },
            new Date()
          );
          return { data: next, value: result };
        }),
      pause: () =>
        // Pausing a word is a server change; it waits for a connection.
        Promise.reject(new Error("offline")),
      session: async ({ sessionId }) => {
        const data = await store.read();
        return roundView(
          findRound(data, sessionId, new Date()),
          withPack(data)
        );
      },
      start: (input) =>
        store.update((data) => {
          const { data: next, round } = startRound(data, input, new Date());
          return { data: next, value: roundView(round, withPack(next)) };
        }),
      undo: (input) =>
        store.update((data) => {
          const { data: next, round } = undoRound(data, input, new Date());
          return { data: next, value: roundView(round, withPack(next)) };
        }),
    },
  };
}

/**
 * Sends rounds studied offline. Finished ones (completed, or their day
 * over) are then dropped from the device; one still running keeps going
 * and sends its newer answers next time. Returns how many rounds went.
 */
export async function syncOffline(
  client: AppRouterClient,
  store: OfflineStore
): Promise<number> {
  const waiting = unsynced(await store.read());
  if (waiting.length === 0) {
    return 0;
  }
  try {
    await client.study.sync({
      deviceNow: new Date(),
      rounds: waiting.map(syncRound),
    });
  } catch (error) {
    if (isRetryable(error)) {
      return 0;
    }
    // Refused for good (a bad round): drop them rather than retry forever.
  }
  const sent = new Map(
    waiting.map((round) => [round.id, round.answers.length])
  );
  const now = new Date();
  await store.update((data) => ({
    data: {
      ...data,
      rounds: data.rounds.flatMap((round) => {
        const count = sent.get(round.id);
        if (count === undefined) {
          return [round];
        }
        const settled = findRound(data, round.id, now);
        const done = settled.status !== "active";
        return done && round.answers.length === count
          ? []
          : [{ ...round, syncedAnswers: count }];
      }),
    },
    value: null,
  }));
  return waiting.length;
}

/**
 * Downloads a fresh pack, once every round is synced: the server's states
 * then include them, so the device's own changes start over.
 */
export async function refreshPack(
  client: AppRouterClient,
  store: OfflineStore
): Promise<boolean> {
  const before = await store.read();
  const now = new Date();
  const running = before.rounds.some(
    (round) => findRound(before, round.id, now).status === "active"
  );
  if (unsynced(before).length > 0 || running) {
    return false;
  }
  const pack = await client.study.pack();
  await store.update((data) => ({
    data: { ...data, pack, states: {} },
    value: null,
  }));
  return true;
}

/** Notes an answer given online, so a pack made before it is replaced. */
export function markStudiedOnline(store: OfflineStore) {
  return store.update((data) => ({
    // Without offline study there's no pack to keep in step.
    data: data.pack ? { ...data, studiedOnlineAt: new Date() } : data,
    value: null,
  }));
}

/** Whether the pack should be replaced: old, or older than online study. */
export function packStale(data: OfflineData, now: Date, maxAgeMs: number) {
  const { pack } = data;
  if (!pack) {
    return false;
  }
  const made = pack.createdAt.getTime();
  return (
    now.getTime() - made > maxAgeMs ||
    (data.studiedOnlineAt !== null && data.studiedOnlineAt.getTime() > made)
  );
}

/** Forgets the pack and any synced rounds (offline study turned off). */
export function clearPack(store: OfflineStore) {
  return store.update((data) => ({
    data: { ...data, pack: null, rounds: unsynced(data) },
    value: null,
  }));
}

/** Forgets everything offline on the device (e.g. the account is gone). */
export function forgetOffline(store: OfflineStore) {
  return store.update(() => ({ data: emptyOfflineData(), value: null }));
}

/**
 * Signing out: sends what's waiting if it can, then forgets the device's
 * offline data, so the next person on it never sees this learner's words.
 */
export async function leaveOffline(
  client: AppRouterClient,
  store: OfflineStore
) {
  await syncOffline(client, store).catch(() => 0);
  await forgetOffline(store);
}
