/** Date and time with the month in letters. Without a time zone, that of the device. */
export const formatDate = (iso: string, timeZone?: string) =>
  new Intl.DateTimeFormat("en-CA", { dateStyle: "long", timeStyle: "short", timeZone }).format(new Date(iso));
