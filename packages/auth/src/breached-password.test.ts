import { describe, expect, it } from "vitest";

import { pwnedPasswords, rangeLists } from "./breached-password";

// SHA-1 of "password": 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8.
const SUFFIX = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";

function answering(body: string, status = 200) {
  const urls: string[] = [];
  const fetcher = (input: RequestInfo | URL) => {
    urls.push(String(input));
    return Promise.resolve(new Response(body, { status }));
  };
  return { fetcher: fetcher as typeof fetch, urls };
}

describe("rangeLists", () => {
  it("finds a listed suffix", () => {
    expect(
      rangeLists(
        `0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${SUFFIX}:9\r\n`,
        SUFFIX
      )
    ).toBe(true);
  });

  it("ignores padding lines with a count of 0", () => {
    expect(rangeLists(`${SUFFIX}:0\r\n`, SUFFIX)).toBe(false);
  });

  it("misses an unlisted suffix", () => {
    expect(rangeLists("0018A45C4D1DEF81644B54AB7F969B88D65:3", SUFFIX)).toBe(
      false
    );
  });
});

describe("pwnedPasswords", () => {
  it("sends only the hash prefix and spots a breached password", async () => {
    const { fetcher, urls } = answering(`${SUFFIX}:10434004\r\n`);
    await expect(pwnedPasswords(fetcher)("password")).resolves.toBe(true);
    expect(urls).toEqual(["https://api.pwnedpasswords.com/range/5BAA6"]);
  });

  it("lets an unlisted password through", async () => {
    const { fetcher } = answering("0018A45C4D1DEF81644B54AB7F969B88D65:3");
    await expect(pwnedPasswords(fetcher)("password")).resolves.toBe(false);
  });

  it("fails open when the service errors or is unreachable", async () => {
    const { fetcher } = answering("", 503);
    await expect(pwnedPasswords(fetcher)("password")).resolves.toBe(false);
    const unreachable = (() =>
      Promise.reject(new TypeError("network"))) as typeof fetch;
    await expect(pwnedPasswords(unreachable)("password")).resolves.toBe(false);
  });

  it("fails open when the service is slow", async () => {
    // Never answers; only the timeout's abort ends it.
    const hanging = ((_input: RequestInfo | URL, init?: RequestInit) => {
      const { promise, reject } = Promise.withResolvers<Response>();
      init?.signal?.addEventListener("abort", () => {
        reject(init.signal?.reason);
      });
      return promise;
    }) as typeof fetch;
    await expect(pwnedPasswords(hanging, 10)("password")).resolves.toBe(false);
  });
});
