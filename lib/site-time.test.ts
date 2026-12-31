import { expect, test } from "vitest";
import { endOfSiteDay, monthsAfter, siteDay } from "./site-time";

test.each([
  ["2027-01-15", "2027-01-16T04:59:59.000Z"],
  ["2027-07-15", "2027-07-16T03:59:59.000Z"],
  // The clocks change on these days.
  ["2027-03-14", "2027-03-15T03:59:59.000Z"],
  ["2027-11-07", "2027-11-08T04:59:59.000Z"],
  ["2027-03-13", "2027-03-14T04:59:59.000Z"],
  ["2027-11-06", "2027-11-07T03:59:59.000Z"],
])("%s ends in Toronto at %s", (day, end) => {
  expect(endOfSiteDay(day).toISOString()).toBe(end);
  expect(siteDay(endOfSiteDay(day))).toBe(day);
  expect(siteDay(new Date(endOfSiteDay(day).getTime() + 1000))).not.toBe(day);
});

test("months later is the same day of the month", () => {
  expect(monthsAfter("2026-12-31", 12)).toBe("2027-12-31");
  expect(monthsAfter("2027-03-10", 60)).toBe("2032-03-10");
});
