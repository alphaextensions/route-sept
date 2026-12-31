import { useSyncExternalStore } from "react";
import { localDay } from "./api";

/** The page may be left open overnight. */
function onReturn(listener: () => void) {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

/**
 * Today in the learner's own calendar, or null on the server and until the page has come to life. The server prepared
 * `days`; with a clock that is further off than any time zone, `serverDay` counts.
 */
export function useLocalDay(days: string[], serverDay: string): string | null {
  const day = useSyncExternalStore(onReturn, () => localDay(), () => null);
  return day === null || days.includes(day) ? day : serverDay;
}
