// Hermes (Expo Go, RN 0.86) lacks the ES2023 copying array methods that the
// shared packages use (`toSorted` in the study state, search and engine).
// Imported first by the root layout; each is defined only when missing.

if (!("toSorted" in Array.prototype)) {
  // oxlint-disable-next-line no-extend-native -- a standard method Hermes lacks
  Object.defineProperty(Array.prototype, "toSorted", {
    configurable: true,
    value<T>(this: T[], compareFn?: (a: T, b: T) => number) {
      // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy
      return [...this].sort(compareFn);
    },
    writable: true,
  });
}

if (!("toReversed" in Array.prototype)) {
  // oxlint-disable-next-line no-extend-native -- a standard method Hermes lacks
  Object.defineProperty(Array.prototype, "toReversed", {
    configurable: true,
    value<T>(this: T[]) {
      // oxlint-disable-next-line unicorn/no-array-reverse -- reverses a fresh copy
      return [...this].reverse();
    },
    writable: true,
  });
}
