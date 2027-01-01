"use client";

import { useSyncExternalStore } from "react";
import { formatDate, formatDay } from "@/lib/format-date";

const never = () => () => {};

/**
 * The learner's local time, or with `day` only the date. The server can't know it, so it shows `utc`, which the browser
 * then replaces.
 */
export function LocalDate({ iso, utc, day }: { iso: string; utc: string; day?: boolean }) {
  const text = useSyncExternalStore(never, () => (day ? formatDay(iso) : formatDate(iso)), () => utc);
  return <time dateTime={iso}>{text}</time>;
}
