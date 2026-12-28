"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { holdsAttempt } from "@/components/test-runner/attempt-session";
import { learnerStorage } from "@/components/test-runner/learner-storage";

/** Another tab may start, finish or answer a test meanwhile. */
function onStorage(listener: () => void) {
  addEventListener("storage", listener);
  return () => removeEventListener("storage", listener);
}

/**
 * Shows `here` when this browser holds the test and may have answers the server lacks, otherwise
 * `elsewhere`. Nothing until that is known, except `unknown` for a browser without JavaScript.
 */
export function OnThisDevice({
  userId,
  id,
  here,
  elsewhere,
  unknown,
}: {
  userId: string;
  id: string;
  here: ReactNode;
  elsewhere: ReactNode;
  unknown: ReactNode;
}) {
  const held = useSyncExternalStore(
    onStorage,
    () => holdsAttempt(learnerStorage(userId), id),
    () => null,
  );
  if (held === null) return <noscript>{unknown}</noscript>;
  return held ? here : elsewhere;
}
