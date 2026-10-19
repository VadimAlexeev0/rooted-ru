import { ORPCError } from "@orpc/client";
import { onlineManager } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from "react";

import type { AppRouterClient, CardAnswer, StudyClient } from "../api";
import { loadProblem } from "../online";
import { flushOutbox, isRetryable } from "./outbox";
import type { Outbox, QueuedAnswer } from "./outbox";
import { currentCard, initialStudyState, studyReducer } from "./state";
import type { PendingAnswer, StudyState } from "./state";

/** Undo stays offered for at least this long after an answer (spec §4.4). */
export const UNDO_MS = 5000;
const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 30_000;

export interface UseStudySessionOptions {
  /** The API, or the device's offline client for a round without one. */
  client: StudyClient;
  /** Client-generated session id; reuse it to resume. */
  sessionId: string;
  timeZone: string;
  /** Called after each saved answer, e.g. to send an analytics event. */
  onSaved?: () => void;
  /**
   * Keeps each answer on the device until the server has it, so closing
   * the tab or app mid-save loses nothing. Leftovers go first on the next
   * start.
   */
  outbox?: Outbox;
  /** Called when an undo couldn't reach the server, to tell the learner. */
  onUndoFailed?: () => void;
}

const sleep = (ms: number) =>
  // oxlint-disable-next-line promise/avoid-new -- timers have no promise API on native
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const failure = (error: unknown) =>
  ({
    error: String(error),
    problem: loadProblem(error, onlineManager.isOnline()),
    type: "failed",
  }) as const;

const conflictReason = (error: unknown): string | null =>
  error instanceof ORPCError && error.code === "CONFLICT"
    ? error.message
    : null;

type Started = ReturnType<StudyClient["study"]["start"]>;

const prestarted = new Map<string, Started>();

/**
 * Starts a session before its screen opens (on the Start round press), so
 * the request overlaps the screen transition. Starting is idempotent per
 * session id, so the screen picks the same request up or simply asks again.
 */
export function prestartSession(
  client: AppRouterClient,
  sessionId: string,
  timeZone: string
) {
  const request = client.study.start({ sessionId, timeZone });
  prestarted.set(sessionId, request);
  // A failed early start is forgotten; the screen asks again and shows it.
  const forgetOnFailure = async () => {
    try {
      await request;
    } catch {
      prestarted.delete(sessionId);
    }
  };
  forgetOnFailure();
}

function startOrResume(
  client: StudyClient,
  sessionId: string,
  timeZone: string
): Started {
  const early = prestarted.get(sessionId);
  prestarted.delete(sessionId);
  return early ?? client.study.start({ sessionId, timeZone });
}

/**
 * Runs one study session against the API: starts or resumes it, saves each
 * answer (retrying with the same idempotency key until it lands, never
 * failing silently), offers undo on the latest answer and resyncs on
 * conflicts. Rendering is left to each platform.
 */
export function useStudySession({
  client,
  onSaved,
  onUndoFailed,
  outbox,
  sessionId,
  timeZone,
}: UseStudySessionOptions) {
  const [state, dispatch] = useReducer(
    studyReducer,
    sessionId,
    initialStudyState
  );
  const stateRef = useRef<StudyState>(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });
  const alive = useRef(true);
  // The round the server is running. Starting while another round is
  // active resumes that one, under its own id, so answers must go there.
  const liveId = useRef(sessionId);
  const start = useCallback(async () => {
    try {
      if (outbox) {
        // Answers left from last time land first, so the round resumes
        // with them in place.
        await flushOutbox(client, outbox);
      }
      const session = await startOrResume(client, sessionId, timeZone);
      liveId.current = session.id;
      if (alive.current) {
        dispatch({ session, type: "loaded" });
      }
    } catch (error) {
      if (alive.current) {
        dispatch(
          conflictReason(error) === "nothing-to-study"
            ? { ...failure(error), problem: "empty" }
            : failure(error)
        );
      }
    }
  }, [client, outbox, sessionId, timeZone]);

  useEffect(() => {
    alive.current = true;
    void start();
    return () => {
      alive.current = false;
    };
  }, [start]);

  const resync = useCallback(async () => {
    const session = await client.study.session({ sessionId: liveId.current });
    if (alive.current) {
      dispatch({ session, type: "loaded" });
    }
  }, [client]);

  // Answers save one at a time, in the order they were given, so the
  // server always gets the card it expects next. A conflict, an expired
  // round or a failure drops the ones queued behind it: the round reloads
  // or stops, and they're asked again.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const generation = useRef(0);

  const send = useCallback(
    async (queued: QueuedAnswer) => {
      const { answer, seq } = queued;
      const settle = () => outbox?.remove(queued);
      const drop = () => {
        generation.current += 1;
      };
      for (let tries = 0; alive.current; tries += 1) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- retries are sequential
          const result = await client.study.answer({
            ...queued,
            answeredAt: new Date(queued.answeredAt),
          });
          // oxlint-disable-next-line no-await-in-loop
          await settle();
          dispatch({ answer, at: Date.now(), result, seq, type: "saved" });
          onSaved?.();
          return;
        } catch (error) {
          const reason = conflictReason(error);
          if (reason === "session-expired") {
            drop();
            // oxlint-disable-next-line no-await-in-loop
            await settle();
            dispatch({ type: "expired" });
            return;
          }
          if (reason) {
            // The server knows better (another tab, a lost response): reload.
            drop();
            // oxlint-disable-next-line no-await-in-loop
            await settle();
            // oxlint-disable-next-line no-await-in-loop
            await resync();
            return;
          }
          if (!isRetryable(error)) {
            drop();
            // oxlint-disable-next-line no-await-in-loop
            await settle();
            dispatch(failure(error));
            return;
          }
          dispatch({ type: "retrying" });
          // oxlint-disable-next-line no-await-in-loop -- backoff between retries
          await sleep(Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** tries));
        }
      }
    },
    [client, onSaved, outbox, resync]
  );

  const save = useCallback(
    (entry: PendingAnswer) => {
      const queued: QueuedAnswer = {
        ...entry,
        answeredAt: new Date().toISOString(),
        sessionId: liveId.current,
      };
      // On the device straight away: the screen has moved on already.
      const kept = outbox?.add(queued);
      const at = generation.current;
      const run = async () => {
        await kept;
        if (at !== generation.current) {
          await outbox?.remove(queued);
          return;
        }
        // A screen that closed leaves it in the outbox for next time.
        if (!alive.current) {
          return;
        }
        try {
          await send(queued);
        } catch (error) {
          // The reload after a conflict failed too.
          generation.current += 1;
          if (alive.current) {
            dispatch(failure(error));
          }
        }
      };
      const previous = queue.current;
      queue.current = (async () => {
        await previous;
        await run();
      })();
    },
    [outbox, send]
  );

  const answer = useCallback(
    (cardAnswer: CardAnswer) => {
      const before = stateRef.current;
      const next = studyReducer(before, { answer: cardAnswer, type: "submit" });
      const entry = next.saving.at(-1);
      if (next === before || !entry) {
        return;
      }
      // A second tap before the next render must see this answer.
      stateRef.current = next;
      dispatch({ answer: cardAnswer, type: "submit" });
      save(entry);
    },
    [save]
  );

  /** Undoes the latest answer; false when the server couldn't be reached. */
  const undo = useCallback(async (): Promise<boolean> => {
    const target = stateRef.current.undo;
    if (
      !target ||
      stateRef.current.pending ||
      stateRef.current.saving.length > 0
    ) {
      return true;
    }
    try {
      const session = await client.study.undo({
        seq: target.seq,
        sessionId: liveId.current,
      });
      if (alive.current) {
        dispatch({ seq: target.seq, session, type: "undone" });
      }
      return true;
    } catch (error) {
      if (conflictReason(error)) {
        try {
          await resync();
          return true;
        } catch {
          // Falls through to the failure below.
        }
      }
      onUndoFailed?.();
      return false;
    }
  }, [client, onUndoFailed, resync]);

  /**
   * Takes the word on the card out of rounds (paused) or out of today's,
   * dropping its cards here; false when the server couldn't be reached.
   */
  const setAside = useCallback(
    async (reason: "paused" | "today"): Promise<boolean> => {
      const card = currentCard(stateRef.current);
      if (
        !card ||
        stateRef.current.pending ||
        stateRef.current.saving.length > 0
      ) {
        return true;
      }
      try {
        await client.study.pause({
          reason,
          sessionId: liveId.current,
          wordId: card.wordId,
        });
        const session = await client.study.session({
          sessionId: liveId.current,
        });
        if (alive.current) {
          dispatch({ session, type: "setAside" });
        }
        return true;
      } catch {
        return false;
      }
    },
    [client]
  );

  return {
    advance: useCallback(() => dispatch({ type: "advance" }), []),
    answer,
    /** Tries starting the round again after it failed to load. */
    restart: useCallback(() => {
      dispatch({ type: "restart" });
      void start();
    }, [start]),
    reveal: useCallback(() => dispatch({ type: "reveal" }), []),
    setAside,
    state,
    undo,
  };
}
