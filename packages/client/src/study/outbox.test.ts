import { ORPCError } from "@orpc/client";
import { describe, expect, it, vi } from "vitest";

import type { AppRouterClient } from "../api";
import { createOutbox, flushOutbox } from "./outbox";
import type { QueuedAnswer } from "./outbox";

function memoryStore() {
  let value: string | null = null;
  return {
    read: () => Promise.resolve(value),
    write: (next: string | null) => {
      value = next;
      return Promise.resolve();
    },
  };
}

const queued = (seq: number): QueuedAnswer => ({
  answer: { prompt: "recall", remembered: true },
  answeredAt: "2027-01-04T08:00:00.000Z",
  attempt: 0,
  seq,
  sessionId: "11111111-1111-4111-8111-111111111111",
});

const clientWith = (answer: (input: unknown) => Promise<unknown>) =>
  ({ study: { answer } }) as unknown as AppRouterClient;

describe("outbox", () => {
  it("keeps answers in order and replaces a resent card", async () => {
    const outbox = createOutbox(memoryStore());
    await outbox.add(queued(1));
    await outbox.add(queued(2));
    await outbox.add({ ...queued(1), answeredAt: "2027-01-04T08:01:00.000Z" });
    const items = await outbox.list();
    expect(items.map((i) => i.seq)).toEqual([2, 1]);
    await outbox.remove(queued(2));
    expect(await outbox.list()).toHaveLength(1);
  });

  it("survives a corrupt store", async () => {
    const outbox = createOutbox({
      read: () => Promise.resolve("{not json"),
      write: () => Promise.resolve(),
    });
    expect(await outbox.list()).toEqual([]);
  });

  it("sends answers at their own time and stops when offline", async () => {
    const outbox = createOutbox(memoryStore());
    await outbox.add(queued(1));
    await outbox.add(queued(2));
    const answer = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await flushOutbox(clientWith(answer), outbox);
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer.mock.calls[0]?.[0]).toMatchObject({
      answeredAt: new Date("2027-01-04T08:00:00.000Z"),
      seq: 1,
    });
    const left = await outbox.list();
    expect(left.map((i) => i.seq)).toEqual([2]);
  });

  it("drops an answer the server refuses for good", async () => {
    const outbox = createOutbox(memoryStore());
    await outbox.add(queued(1));
    const answer = vi
      .fn()
      .mockRejectedValue(
        new ORPCError("CONFLICT", { message: "session-expired", status: 409 })
      );
    await flushOutbox(clientWith(answer), outbox);
    expect(await outbox.list()).toEqual([]);
  });
});
