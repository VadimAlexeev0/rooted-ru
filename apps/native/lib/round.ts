import { prestartSession } from "@rooted-ru/client/study/use-study-session";
import { router } from "expo-router";

import { client, timeZone } from "@/utils/orpc";

import { newSessionId } from "./session-id";

/**
 * Opens a fresh round. The session starts as the button is pressed, so the
 * first card is usually ready by the time the screen has slid in.
 */
export function startRound({ replace = false } = {}) {
  const id = newSessionId();
  prestartSession(client, id, timeZone());
  const target = { params: { id }, pathname: "/study" } as const;
  if (replace) {
    router.replace(target);
  } else {
    router.push(target);
  }
}
