// Premium gating on the client (spec §8). The server decides: an entitled
// procedure refuses a free learner with PREMIUM_REQUIRED. The client only
// turns that refusal, or a known lock, into the paywall instead of an error.

/** Whether an oRPC error is the server's "this is part of Premium". */
export function isPremiumRequired(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "PREMIUM_REQUIRED"
  );
}

/** What `billing.status` says about locks. */
export interface GateState {
  premium: boolean;
  enforced: boolean;
}

/**
 * Whether Premium features show as locked: payments are enforced and the
 * learner doesn't have Premium. Unknown status shows them open; the server
 * still refuses if they aren't.
 */
export function premiumLocked(state?: GateState): boolean {
  return Boolean(state?.enforced && !state.premium);
}
