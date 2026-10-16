import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

// Connectivity and failed-load wording shared by web and native (spec §7.2
// empty states, §7.9 Reconnect). React Query's onlineManager is the one
// source: the browser's online events on web, NetInfo on native.

/** Whether the device has a connection, live. */
export const useOnline = () =>
  useSyncExternalStore(
    (notify) => onlineManager.subscribe(notify),
    () => onlineManager.isOnline(),
    () => true
  );

export type LoadProblem = "offline" | "signedOut" | "failed";

/** Why a load failed, for picking what to tell the learner. */
export function loadProblem(error: unknown, online: boolean): LoadProblem {
  if (!online) {
    return "offline";
  }
  const code = (error as { code?: unknown } | null)?.code;
  return code === "UNAUTHORIZED" ? "signedOut" : "failed";
}

export const PROBLEM_COPY: Record<
  LoadProblem,
  { title: string; body: string; action: string }
> = {
  failed: {
    action: "Try again",
    body: "Something went wrong on our side. Your progress is safe.",
    title: "Couldn’t load this",
  },
  offline: {
    action: "Try again",
    body: "Reviews need a connection for now. Your progress is safe.",
    title: "You’re offline",
  },
  signedOut: {
    action: "Reconnect",
    body: "Your session needs refreshing. Your words and progress are kept.",
    title: "Lost touch with your account",
  },
};

/**
 * Whether a query has nothing to show and won't get it by waiting: it
 * failed, or React Query paused it for lack of a connection.
 */
export const cannotLoad = (query: {
  data: unknown;
  isError: boolean;
  fetchStatus: string;
}) =>
  query.data === undefined && (query.isError || query.fetchStatus === "paused");
