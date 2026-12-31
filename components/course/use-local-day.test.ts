import { expect, test } from "vitest";
import { clockOffset } from "./use-local-day";

const days = ["2026-02-28", "2026-03-01", "2026-03-02"];

test("the device's day counts when it can be the learner's, and else the server's", () => {
  for (const day of days) expect(clockOffset(day, days, days[1])).toBe(0);
  expect(clockOffset("2026-03-11", days, days[1])).toBe(-10);
  expect(clockOffset("2025-03-01", days, days[1])).toBe(365);
});
