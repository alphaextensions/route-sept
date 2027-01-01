import { expect, test } from "vitest";
import { reviewGoal, today } from "./plan";

const lessons = Array.from({ length: 10 }, (_, i) => ({ id: `l${i + 1}`, minutes: 30 }));
const plan = (input: Partial<Parameters<typeof today>[0]> = {}) =>
  today({
    lessons, done: new Set(), open: () => true, dueCards: 0, testDate: null, dailyMinutes: null, now: "2026-03-01", ...input,
  });

test("without an exam date there is a next lesson but no pace", () => {
  expect(plan({ dueCards: 7 })).toEqual({
    next: "l1", reviews: 7, pace: "none", lessonsLeft: 10, lockedLeft: 0, daysLeft: null, perWeek: null, minutesADay: null, lessonMinutes: 300, mockMinutes: 0,
  });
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
    next: null, reviews: 0, pace: "none", lessonsLeft: 0, lockedLeft: 8, daysLeft: 92, perWeek: null, minutesADay: null, lessonMinutes: 0, mockMinutes: 0,
  });
  expect(plan({ ...free, testDate: "2026-02-01" }).pace).toBe("past");
});

test("a lesson that is no longer in the course changes nothing", () => {
  expect(plan({ done: new Set(["old"]) })).toMatchObject({ next: "l1", lessonsLeft: 10 });
});

test("the learner's own minutes decide what is tight, whatever the number of lessons", () => {
  // 10 lessons of 30 minutes in 12 days are 25 minutes a day, and their review 15 or so.
  const testDate = "2026-03-13";
  expect(plan({ testDate, dailyMinutes: 45 })).toMatchObject({ pace: "on-track", daysLeft: 12, perWeek: 6 });
  expect(plan({ testDate, dailyMinutes: 60 }).pace).toBe("on-track");
  expect(plan({ testDate, dailyMinutes: 30 }).pace).toBe("tight");
  // Until they say, half an hour.
  expect(plan({ testDate, dailyMinutes: null })).toEqual(plan({ testDate, dailyMinutes: 30 }));
});

test("with 45 minutes a day and 105 days, the whole course and the three mock exams of the plan fit", () => {
  const course = Array.from({ length: 79 }, (_, i) => ({ id: `l${i}`, minutes: 33 }));
  expect(plan({ lessons: course, mockMinutes: 3 * 167, testDate: "2026-06-14", dailyMinutes: 45 })).toMatchObject({ pace: "on-track", daysLeft: 105 });
  expect(plan({ lessons: course, mockMinutes: 3 * 167, testDate: "2026-06-14", dailyMinutes: 30 }).pace).toBe("tight");
});

test("ahead when half of the daily minutes are enough for the lessons and the review", () => {
  // 10 lessons of 30 minutes in 60 days are 5 minutes a day, and the review at least 5.
  const testDate = "2026-04-30";
  expect(plan({ testDate, dailyMinutes: 30 })).toMatchObject({ pace: "ahead", perWeek: 2, minutesADay: 10 });
  expect(plan({ testDate, dailyMinutes: 15 })).toMatchObject({ pace: "on-track", perWeek: 2 });
});

test("the papers of the mock exams take their time too", () => {
  const testDate = "2026-04-30";
  expect(plan({ testDate, mockMinutes: 600 })).toMatchObject({ minutesADay: 20, pace: "on-track", mockMinutes: 600 });
  const done = new Set(lessons.map(({ id }) => id));
  expect(plan({ testDate, done, mockMinutes: 600 })).toMatchObject({ lessonsLeft: 0, minutesADay: 15 });
});

test("the review of a day follows the learner's minutes, from one go to forty phrases", () => {
  expect([15, 30, 45, 60, null].map(reviewGoal)).toEqual([15, 30, 40, 40, 30]);
});

test("the day of the exam is not past yet; the day after is", () => {
  expect(plan({ testDate: "2026-03-01" })).toMatchObject({ pace: "tight", daysLeft: 0, perWeek: 70 });
  expect(plan({ testDate: "2026-02-28" })).toEqual({ next: "l1", reviews: 0, pace: "past", lessonsLeft: 10, lockedLeft: 0, daysLeft: null, perWeek: null, minutesADay: null, lessonMinutes: 300, mockMinutes: 0 });
});

test("with nothing left there is no next lesson, and the learner is ahead", () => {
  const done = new Set(lessons.map(({ id }) => id));
  expect(plan({ done, testDate: "2026-03-01" })).toEqual({ next: null, reviews: 0, pace: "ahead", lessonsLeft: 0, lockedLeft: 0, daysLeft: 0, perWeek: 0, minutesADay: 0, lessonMinutes: 0, mockMinutes: 0 });
  expect(plan({ done })).toMatchObject({ next: null, pace: "none" });
});
