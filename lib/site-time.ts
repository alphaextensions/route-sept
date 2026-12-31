/** Where a day that staff choose begins and ends, wherever they are themselves. */
export const SITE_TIME_ZONE = "America/Toronto";
export const SITE_TIME_NAME = "Toronto time";

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: SITE_TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
/** How far the site's clocks are ahead of UTC at this moment, in milliseconds. */
function ahead(time: number): number {
  const part = Object.fromEntries(parts.formatToParts(time).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - time;
}

/** The day it is, as YYYY-MM-DD. */
export const siteDay = (now: Date) => new Date(now.getTime() + ahead(Math.floor(now.getTime() / 1000) * 1000)).toISOString().slice(0, 10);

/** The last second of a day, YYYY-MM-DD. */
export function endOfSiteDay(day: string): Date {
  const clock = Date.parse(`${day}T23:59:59Z`);
  // The clocks change at night, but never in the hour before midnight, so the second look has the right distance.
  return new Date(clock - ahead(clock - ahead(clock)));
}

/** The same day so many months later. */
export function monthsAfter(day: string, months: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}
