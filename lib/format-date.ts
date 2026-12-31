/** Date and time with the month in letters. Without a time zone, that of the device. */
export const formatDate = (iso: string, timeZone?: string) =>
  new Intl.DateTimeFormat("en-CA", { dateStyle: "long", timeStyle: "short", timeZone }).format(new Date(iso));

/** The date alone. A calendar day, written YYYY-MM-DD, has no time zone: pass "UTC" for it. */
export const formatDay = (iso: string, timeZone?: string) =>
  new Intl.DateTimeFormat("en-CA", { dateStyle: "long", timeZone }).format(new Date(iso));
