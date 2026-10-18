import { offlineBannerLine } from "@rooted-ru/client/offline/copy";
import { loadProblem, PROBLEM_COPY, useOnline } from "@rooted-ru/client/online";
import { Button } from "@rooted-ru/ui/components/button";
import { CloudOff, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

/**
 * What a page shows when its data couldn't load: offline, a session to
 * Reconnect (spec §7.9), or a plain failure, each with one way forward.
 * Nothing here signs the learner out; Reconnect only re-checks the session.
 */
export function LoadNotice({
  compact = false,
  query,
}: {
  /** A section of a page rather than the whole page: smaller, no h1. */
  compact?: boolean;
  query: { error: unknown; refetch: () => Promise<unknown> };
}) {
  const online = useOnline();
  const problem = loadProblem(query.error, online);
  const copy = PROBLEM_COPY[problem];
  const [busy, setBusy] = useState(false);

  const retry = async () => {
    setBusy(true);
    if (problem === "signedOut") {
      authClient.$store.notify("$sessionSignal");
    }
    try {
      await query.refetch();
    } catch {
      // The query keeps its error, and this notice stays up.
    }
    setBusy(false);
  };

  const Glyph = problem === "offline" ? CloudOff : RefreshCw;
  if (compact) {
    return (
      <div
        className="bg-card grid justify-items-start gap-3 rounded-2xl p-5"
        role="alert"
      >
        <div className="grid gap-1">
          <p className="text-[17px] font-semibold">{copy.title}</p>
          <p className="text-muted-foreground text-[15px]">{copy.body}</p>
        </div>
        <Button disabled={busy} onClick={retry} size="sm" variant="secondary">
          {busy ? <Loader2 className="animate-spin" /> : <Glyph aria-hidden />}
          {copy.action}
        </Button>
      </div>
    );
  }
  return (
    <div
      className="grid justify-items-center gap-6 py-20 text-center"
      role="alert"
    >
      <span className="bg-foreground/6 text-muted-foreground grid size-16 place-items-center rounded-full">
        <Glyph aria-hidden className="size-7" strokeWidth={1.75} />
      </span>
      <div className="grid max-w-sm gap-2">
        <h1 className="font-headword text-[28px]/[1.3] font-semibold">
          {copy.title}
        </h1>
        <p className="text-muted-foreground text-[17px]/6">{copy.body}</p>
      </div>
      <Button disabled={busy} onClick={retry} size="lg" variant="secondary">
        {busy ? <Loader2 className="animate-spin" /> : null}
        {copy.action}
      </Button>
    </div>
  );
}

/** A slim line while offline over data that's already on screen. */
export function OfflineBanner({
  ready = false,
}: {
  /** Offline study is on and its pack is fresh. */
  ready?: boolean;
}) {
  const online = useOnline();
  if (online) {
    return null;
  }
  return (
    <p
      aria-live="polite"
      className="bg-foreground/6 text-muted-foreground flex items-center gap-2.5 rounded-[14px] px-4 py-3 text-sm"
    >
      <CloudOff aria-hidden className="size-[18px] shrink-0" />
      {offlineBannerLine(ready)}
    </p>
  );
}
