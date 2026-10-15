import { prestartSession } from "@rooted-ru/client/study/use-study-session";

import { client, timeZone } from "@/utils/orpc";

/**
 * A fresh round's session id, already starting on the server so the first
 * card is ready by the time the study page renders.
 */
export function newRound(): string {
  const id = crypto.randomUUID();
  prestartSession(client, id, timeZone());
  return id;
}
