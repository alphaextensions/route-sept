"use client";

import { useSyncExternalStore } from "react";
import { formatDate } from "@/lib/format-date";

const never = () => () => {};

/** The learner's local time. The server can't know it, so it shows `utc`, which the browser then replaces. */
export function LocalDate({ iso, utc }: { iso: string; utc: string }) {
  const text = useSyncExternalStore(never, () => formatDate(iso), () => utc);
  return <time dateTime={iso}>{text}</time>;
}
