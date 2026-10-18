import { ORPCError } from "@orpc/client";
import { useEffect } from "react";

import type { AppRouterClient, CardAnswer } from "../api";

// Answers waiting to reach the server, kept on the device so closing the
// tab or the app mid-save loses nothing. Each one carries the time it was
// given, so it counts then, not when it finally lands.

/** Where a platform keeps the outbox: localStorage on web, a file on native. */
export interface OutboxStore {
  read: () => Promise<string | null>;
  write: (value: string | null) => Promise<void>;
}

export interface QueuedAnswer {
  sessionId: string;
  seq: number;
  attempt: number;
  answer: CardAnswer;
  /** ISO time the learner answered. */
  answeredAt: string;
}

/** Network failures, 5xx and rate limits are worth retrying; a 4xx is final. */
export const isRetryable = (error: unknown) =>
  !(error instanceof ORPCError) || error.status >= 500 || error.status === 429;

const sameCard = (a: QueuedAnswer, b: QueuedAnswer) =>
  a.sessionId === b.sessionId && a.seq === b.seq && a.attempt === b.attempt;

function parse(raw: string | null): QueuedAnswer[] {
  if (!raw) {
    return [];
  }
  try {
    const items: unknown = JSON.parse(raw);
    return Array.isArray(items) ? (items as QueuedAnswer[]) : [];
  } catch {
    return [];
  }
}

export interface Outbox {
  add: (item: QueuedAnswer) => Promise<void>;
  remove: (item: QueuedAnswer) => Promise<void>;
  list: () => Promise<QueuedAnswer[]>;
}

export function createOutbox(store: OutboxStore): Outbox {
  // Writes run one after another so two quick changes can't race.
  let queue: Promise<void> = Promise.resolve();
  const read = async () => {
    try {
      return parse(await store.read());
    } catch {
      return [];
    }
  };
  const write = async (
    previous: Promise<void>,
    update: (items: QueuedAnswer[]) => QueuedAnswer[]
  ) => {
    await previous;
    try {
      const items = update(await read());
      await store.write(items.length > 0 ? JSON.stringify(items) : null);
    } catch {
      // Storage can be full or blocked; the answer still goes by network.
    }
  };
  const change = (update: (items: QueuedAnswer[]) => QueuedAnswer[]) => {
    queue = write(queue, update);
    return queue;
  };
  return {
    add: (item) =>
      change((items) => [...items.filter((i) => !sameCard(i, item)), item]),
    list: async () => {
      await queue;
      return read();
    },
    remove: (item) =>
      change((items) => items.filter((i) => !sameCard(i, item))),
  };
}

/**
 * Sends answers left from an earlier visit, oldest first. Stops at the first
 * network failure (they wait for next time); drops any the server refuses
 * for good, such as a round that closed before they were given.
 */
export async function flushOutbox(
  client: AppRouterClient,
  outbox: Outbox
): Promise<void> {
  const items = await outbox.list();
  for (const item of items) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- answers land in order
      await client.study.answer({
        answer: item.answer,
        answeredAt: new Date(item.answeredAt),
        attempt: item.attempt,
        seq: item.seq,
        sessionId: item.sessionId,
      });
    } catch (error) {
      if (isRetryable(error)) {
        return;
      }
    }
    // oxlint-disable-next-line no-await-in-loop
    await outbox.remove(item);
  }
}

/**
 * Sends leftover answers once when a screen opens (Today), then calls
 * `onFlushed` so its numbers refresh with them counted.
 */
export function useFlushOutbox(
  client: AppRouterClient,
  outbox: Outbox,
  onFlushed: () => void
) {
  useEffect(() => {
    let alive = true;
    const run = async () => {
      const waiting = await outbox.list();
      if (waiting.length === 0) {
        return;
      }
      await flushOutbox(client, outbox);
      if (alive) {
        onFlushed();
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [client, outbox, onFlushed]);
}
