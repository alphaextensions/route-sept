import { expect, test } from "vitest";
import { addDays, daysBetween, nextStage } from "./review";

test("a remembered phrase waits 3, 7, 16 and 35 days, then 35 each time", () => {
  let stage = 0;
  const waits = Array.from({ length: 6 }, () => {
    const next = nextStage(stage, true);
    stage = next.stage;
    return [next.stage, next.days];
  });
  expect(waits).toEqual([[1, 3], [2, 7], [3, 16], [4, 35], [4, 35], [4, 35]]);
});

test.each([0, 1, 4])("a forgotten phrase at stage %i starts again tomorrow", (stage) => {
  expect(nextStage(stage, false)).toEqual({ stage: 0, days: 1 });
});

test("calendar days cross months, leap days and clock changes", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  expect(addDays("2026-03-07", 35)).toBe("2026-04-11");
  expect(daysBetween("2026-03-07", "2026-04-11")).toBe(35);
  expect(daysBetween("2026-03-07", "2026-03-06")).toBe(-1);
});
