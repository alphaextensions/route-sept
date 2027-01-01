import { expect, test } from "vitest";
import { paceText } from "./pace";
import { today } from "./plan";

const text = (lessons: number, testDate: string | null, { locked = 0, dailyMinutes = null as number | null, mockMinutes = 0 } = {}) => {
  const all = Array.from({ length: lessons + locked }, (_, i) => ({ id: `l${i}`, minutes: 30 }));
  const open = (id: string) => Number(id.slice(1)) < lessons;
  return paceText(today({ lessons: all, done: new Set(), open, dueCards: 0, testDate, dailyMinutes, mockMinutes, now: "2026-03-01" }), testDate, dailyMinutes);
};

test("each pace in plain words", () => {
  expect(text(10, null)).toBe("Add your exam date, and this page tells you how many lessons a week to plan.");
  expect(text(10, "2026-05-10")).toBe("Your exam is in 70 days. One lesson a week is enough to finish the 10 that are left, so you have time to spare.");
  expect(text(40, "2026-05-10", { dailyMinutes: 45 })).toBe("Your exam is in 70 days. 4 lessons a week, about 30 minutes a day with your review, finish the 40 that are left in time.");
  expect(text(60, "2026-05-10")).toBe(
    "Your exam is in 70 days. Time is short: the 60 lessons left would take about 45 minutes a day with your review, and this plan counts on 30 until you say how many you have. You can give it more minutes on the account page, or choose what to leave out.",
  );
  expect(text(10, "2026-02-10")).toBe("Your exam date, February 10, 2026, has passed. If you plan to take the exam again, set the new date and the plan follows.");
});

test("the last days don't push, and the day itself asks for nothing", () => {
  expect(text(9, "2026-03-04")).toBe("Your exam is in 3 days. 9 lessons are left. Do what you have time for, and rest before the day.");
  expect(text(1, "2026-03-02")).toBe("Your exam is tomorrow. One lesson is left. Do what you have time for, and rest before the day.");
  expect(text(9, "2026-03-01")).toBe("Your exam is today. Good luck!");
  expect(text(1, "2026-03-31")).toContain("Your exam is in 30 days. There is one lesson left, so you have time to spare.");
});

test("nothing left to do, and only locked lessons left", () => {
  expect(text(0, "2026-05-10")).toBe("Your exam is in 70 days. You have finished every lesson: keep your phrases fresh until then.");
  expect(text(0, "2026-05-10", { locked: 55 })).toBe("Your exam is in 70 days.");
  expect(text(5, "2026-05-10", { locked: 55 })).toMatch(/This counts only the lessons that are open to you\.$/);
});

test("time is short only against the learner's own minutes, and the mock exams stay", () => {
  expect(text(60, "2026-05-10", { dailyMinutes: 15, mockMinutes: 501 })).toBe(
    "Your exam is in 70 days. Time is short: the 60 lessons left would take about 45 minutes a day with your review and the mock exams, and you planned 15. You can give it more minutes on the account page, or choose what to leave out. The mock exams stay in your plan either way.",
  );
  expect(text(60, "2026-05-10", { dailyMinutes: 60, mockMinutes: 501 })).toContain("with your review and the mock exams, finish the 60 that are left in time.");
  // Never the end of the course, in silence.
  for (const dailyMinutes of [null, 15, 30, 45, 60]) for (const lessons of [10, 40, 60, 90]) expect(text(lessons, "2026-05-10", { dailyMinutes })).not.toMatch(/a lot|go in order|don’t have to finish/);
  expect(text(0, "2026-05-10", { mockMinutes: 167 })).toContain("You have finished every lesson: take the mock exams that are left, and keep your phrases fresh");
});

test("no pace promises a result", () => {
  for (const lessons of [0, 1, 10, 40, 60]) expect(text(lessons, "2026-05-10")).not.toMatch(/NCLC|score|pass|guarantee/i);
});
