import { useState, useSyncExternalStore } from "react";
import { addDays, daysBetween } from "@/lib/course/review";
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

/**
 * The learner's day of a moment that the server noted. `prepared`: the days that it can be now. When the device's own day isn't one
 * of them, its clock or time zone is wrong, and the server's day counts here as everywhere on the page.
 */
export const dayOf = (moment: string, prepared: string[], local = localDay()) =>
  prepared.includes(local) ? localDay(new Date(moment)) : new Date(moment).toISOString().slice(0, 10);

/** How many days to add to the device's day to get the learner's: none, unless its clock is further off than any time zone. */
export const clockOffset = (local: string, days: string[], serverDay: string) => (days.includes(local) ? 0 : daysBetween(local, serverDay));

/**
 * The same day for a page that has to know it later too, also when it was left open for some nights. `now()` is the day at
 * that moment. The clock is judged when `days` arrive from the server, and not again until the next ones do.
 */
export function useLearnerDay(days: string[], serverDay: string): { day: string; now: () => string } | null {
  const local = useSyncExternalStore(onReturn, () => localDay(), () => null);
  const [clock, setClock] = useState<{ serverDay: string; offset: number } | null>(null);
  if (local === null) return null;
  const offset = clock?.serverDay === serverDay ? clock.offset : clockOffset(local, days, serverDay);
  if (clock?.serverDay !== serverDay) setClock({ serverDay, offset });
  // A clock that has been put right meanwhile needs no help.
  const learnerDay = (local: string) => (days.includes(local) ? local : addDays(local, offset));
  return { day: learnerDay(local), now: () => learnerDay(localDay()) };
}
