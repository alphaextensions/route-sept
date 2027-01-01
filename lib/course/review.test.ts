import { expect, test } from "vitest";
import { addDays, daysBetween, dueAfter, dueBy, nearDays, nextStage, whenDue } from "./review";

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

test("the learner's day is one of three around the server's", () => {
  expect(nearDays(new Date("2026-03-01T02:00:00Z"))).toEqual(["2026-02-28", "2026-03-01", "2026-03-02"]);
});

test("phrases are counted up to a day, and the next ones after it", () => {
  const days = [{ due: "2026-02-20", count: 2 }, { due: "2026-03-01", count: 3 }, { due: "2026-03-04", count: 4 }];
  expect(["2026-02-19", "2026-03-01", "2026-03-03", "2026-03-04"].map((day) => dueBy(days, day))).toEqual([0, 5, 5, 9]);
  expect(dueAfter(days, "2026-03-01")).toEqual({ due: "2026-03-04", count: 4 });
  expect(dueAfter(days, "2026-03-04")).toBeNull();
});

test("a day to come is named the way people say it", () => {
  expect(whenDue("2026-03-02", "2026-03-01")).toBe("tomorrow");
  expect(whenDue("2026-03-08", "2026-03-01")).toBe("in 7 days");
  expect(whenDue("2026-03-01", "2026-03-01")).toBe("today");
});
