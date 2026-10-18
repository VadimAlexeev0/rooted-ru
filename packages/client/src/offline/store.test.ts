import { describe, expect, it } from "vitest";

import { emptyOfflineData } from "./round";
import type { OfflinePack } from "./round";
import { createOfflineStore, packStale, parseOfflineData } from "./store";

describe("the offline store", () => {
  it("reads its dates back as dates, and starts empty on bad data", () => {
    const data = parseOfflineData(
      JSON.stringify({
        pack: null,
        rounds: [],
        states: { 7: { due: "2027-06-15T08:00:00.000Z", lemma: "дом" } },
      })
    );
    const state = data.states[7] as unknown as { due: Date; lemma: string };
    expect(state.due).toBeInstanceOf(Date);
    expect(state.lemma).toBe("дом");
    expect(parseOfflineData("{oops")).toEqual(emptyOfflineData());
  });

  it("applies changes in order and clears storage when empty", async () => {
    const writes: (string | null)[] = [];
    const store = createOfflineStore({
      read: () => Promise.resolve(null),
      write: (value) => {
        writes.push(value);
        return Promise.resolve();
      },
    });
    let heard = 0;
    store.subscribe(() => {
      heard += 1;
    });
    await Promise.all([
      store.update((data) => ({
        data: { ...data, states: { 1: null } },
        value: 1,
      })),
      store.update((data) => ({
        data: { ...data, states: { ...data.states, 2: null } },
        value: 2,
      })),
    ]);
    const data = await store.read();
    expect(Object.keys(data.states)).toEqual(["1", "2"]);
    // No pack and no rounds: nothing worth keeping on the device.
    expect(writes).toEqual([null, null]);
    // The first read, then each save.
    expect(heard).toBe(3);
  });

  it("replaces a pack that's old or older than online study", () => {
    const made = new Date("2027-06-14T18:00:00Z");
    const pack = { createdAt: made } as OfflinePack;
    const hours = (n: number) => new Date(made.getTime() + n * 3_600_000);
    const day = 12 * 3_600_000;
    const data = { ...emptyOfflineData(), pack };
    expect(packStale(emptyOfflineData(), hours(48), day)).toBe(false);
    expect(packStale(data, hours(2), day)).toBe(false);
    expect(packStale(data, hours(13), day)).toBe(true);
    expect(
      packStale({ ...data, studiedOnlineAt: hours(1) }, hours(2), day)
    ).toBe(true);
    expect(
      packStale({ ...data, studiedOnlineAt: hours(-1) }, hours(2), day)
    ).toBe(false);
  });
});
