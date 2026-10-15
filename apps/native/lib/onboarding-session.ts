import { useSyncExternalStore } from "react";

// While onboarding runs, the learner is signed in at its very end. That flips
// the root layout's guards, and a guard flip sends the router to the first
// screen still allowed (Today, which would bounce back to a fresh
// onboarding). Holding the signed-out screens open until the first round
// starts keeps the router still.

let active = false;
const listeners = new Set<() => void>();

export function setOnboardingActive(value: boolean) {
  if (active === value) {
    return;
  }
  active = value;
  for (const listener of listeners) {
    listener();
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useOnboardingActive(): boolean {
  return useSyncExternalStore(subscribe, () => active);
}
