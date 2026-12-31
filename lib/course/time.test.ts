import { expect, test } from "vitest";
import { minutesText } from "./time";

test("minutes read as people say them", () => {
  expect([1, 25, 60, 70, 75, 90, 120, 121].map(minutesText)).toEqual([
    "1 minute", "25 minutes", "60 minutes", "70 minutes", "1 hour 15 minutes", "1 hour 30 minutes", "2 hours", "2 hours 1 minute",
  ]);
});
