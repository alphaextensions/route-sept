import { expect, test } from "vitest";
import { today } from "./plan";

const lessonOrder = Array.from({ length: 10 }, (_, i) => `l${i + 1}`);
const plan = (input: Partial<Parameters<typeof today>[0]> = {}) =>
  today({
    lessonOrder, done: new Set(), open: () => true, dueCards: 0, testDate: null, dailyMinutes: null, now: "2026-03-01", ...input,
  });

test("without an exam date there is a next lesson but no pace", () => {
  expect(plan({ dueCards: 7 })).toEqual({ next: "l1", reviews: 7, pace: "none", lessonsLeft: 10, lockedLeft: 0, daysLeft: null, perWeek: null });
});

test("next is the first lesson that is open and not done, even after one done out of order", () => {
  expect(plan({ done: new Set(["l1", "l3"]) })).toMatchObject({ next: "l2", lessonsLeft: 8 });
  expect(plan({ done: new Set(["l1"]), open: (id) => id !== "l2" })).toMatchObject({ next: "l3", lessonsLeft: 8 });
});

test("lessons the learner can't open are counted apart", () => {
  const open = (id: string) => id === "l1" || id === "l2";
  expect(plan({ done: new Set(["l1"]), open })).toMatchObject({ next: "l2", lessonsLeft: 1, lockedLeft: 8 });
  // One finished while it was open is neither.
  expect(plan({ done: new Set(["l1", "l9"]), open })).toMatchObject({ lessonsLeft: 1, lockedLeft: 7 });
});

test("with only locked lessons left there is no pace", () => {
  const free = { done: new Set(["l1", "l2"]), open: (id: string) => id === "l1" || id === "l2" };
  expect(plan({ ...free, testDate: "2026-06-01" })).toEqual({
    next: null, reviews: 0, pace: "none", lessonsLeft: 0, lockedLeft: 8, daysLeft: 92, perWeek: null,
  });
  expect(plan({ ...free, testDate: "2026-02-01" }).pace).toBe("past");
});

test("a lesson that is no longer in the course changes nothing", () => {
  expect(plan({ done: new Set(["old"]) })).toMatchObject({ next: "l1", lessonsLeft: 10 });
});

test("5 lessons a week is on track, more is tight", () => {
  // 10 lessons in 14 days are 5 a week; in 13 days a little more.
  expect(plan({ testDate: "2026-03-15" })).toMatchObject({ pace: "on-track", daysLeft: 14, perWeek: 5 });
  expect(plan({ testDate: "2026-03-14" })).toMatchObject({ pace: "tight", daysLeft: 13, perWeek: 6 });
});

test("ahead when half of the daily minutes are enough", () => {
  // 10 lessons in 28 days are 2.5 a week. 30 minutes a day are 7 lessons a week, 15 are 3.5.
  const testDate = "2026-03-29";
  expect(plan({ testDate, dailyMinutes: 30 })).toMatchObject({ pace: "ahead", perWeek: 3 });
  expect(plan({ testDate, dailyMinutes: 15 })).toMatchObject({ pace: "on-track", perWeek: 3 });
  expect(plan({ testDate, dailyMinutes: null })).toEqual(plan({ testDate, dailyMinutes: 30 }));
});

test("much time every day doesn't make more than 5 a week less tight", () => {
  expect(plan({ testDate: "2026-03-14", dailyMinutes: 60 }).pace).toBe("tight");
});

test("the day of the exam is not past yet; the day after is", () => {
  expect(plan({ testDate: "2026-03-01" })).toMatchObject({ pace: "tight", daysLeft: 0, perWeek: 70 });
  expect(plan({ testDate: "2026-02-28" })).toEqual({ next: "l1", reviews: 0, pace: "past", lessonsLeft: 10, lockedLeft: 0, daysLeft: null, perWeek: null });
});

test("with nothing left there is no next lesson, and the learner is ahead", () => {
  const done = new Set(lessonOrder);
  expect(plan({ done, testDate: "2026-03-01" })).toEqual({ next: null, reviews: 0, pace: "ahead", lessonsLeft: 0, lockedLeft: 0, daysLeft: 0, perWeek: 0 });
  expect(plan({ done })).toMatchObject({ next: null, pace: "none" });
});
