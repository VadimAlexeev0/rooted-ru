import { createOutbox } from "@rooted-ru/client/study/outbox";

// The study outbox in localStorage: answers the server hasn't confirmed yet
// survive closing the tab. Storage can be blocked (private mode, the server
// render), so every access is guarded.

const KEY = "rooted-ru.outbox";

export const outbox = createOutbox({
  read: () => {
    try {
      return Promise.resolve(localStorage.getItem(KEY));
    } catch {
      return Promise.resolve(null);
    }
  },
  write: (value) => {
    try {
      if (value === null) {
        localStorage.removeItem(KEY);
      } else {
        localStorage.setItem(KEY, value);
      }
    } catch {
      // Blocked storage: answers still go by network, just not kept.
    }
    return Promise.resolve();
  },
});
