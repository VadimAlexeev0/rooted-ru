import { createOutbox } from "@rooted-ru/client/study/outbox";
import { File, Paths } from "expo-file-system";

// The study outbox in the app's documents: answers the server hasn't
// confirmed yet survive the app being closed or killed.

const file = () => new File(Paths.document, "study-outbox.json");

export const outbox = createOutbox({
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
