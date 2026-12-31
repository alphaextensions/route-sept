import { expect, test } from "vitest";
import { clockOffset, dayOf } from "./use-local-day";

const days = ["2026-02-28", "2026-03-01", "2026-03-02"];

test("the device's day counts when it can be the learner's, and else the server's", () => {
  for (const day of days) expect(clockOffset(day, days, days[1])).toBe(0);
  expect(clockOffset("2026-03-11", days, days[1])).toBe(-10);
  expect(clockOffset("2025-03-01", days, days[1])).toBe(365);
});

test("a moment that the server noted falls on the learner's day, and with a wrong clock on the server's", () => {
  const moment = "2026-03-01T12:00:00Z";
  expect(dayOf(moment, days, days[0])).toBe("2026-03-01");
  // Whatever the time zone of the device is set to.
  expect(dayOf("2026-03-01T23:59:00Z", days, "2030-01-01")).toBe("2026-03-01");
  expect(dayOf("2026-03-01T00:01:00Z", days, "2030-01-01")).toBe("2026-03-01");
});
