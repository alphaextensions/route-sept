import { expect, test } from "vitest";
import { daysFor, planDay, reviewMinutes, type DayLesson } from "./day";

const lesson = (id: string, minutes = 25, state: DayLesson["state"] = "new"): DayLesson => ({
  id, minutes, state, kind: "lesson", title: `Lesson ${id}`, goal: "", moduleTitle: "Module",
});
const lessons = ["l1", "l2", "l3", "l4"].map((id) => lesson(id));
const plan = (input: Partial<Parameters<typeof planDay>[0]> = {}) =>
  planDay({ due: 0, testFirst: false, lessons, dailyMinutes: null, minutesDone: 0, ...input });
const names = ({ items }: ReturnType<typeof planDay>) => items.map((item) => (item.kind === "lesson" ? item.lesson.id : item.kind));

test("review comes before the lesson, and only when phrases are due", () => {
  expect(names(plan())).toEqual(["l1"]);
  expect(names(plan({ due: 4 }))).toEqual(["review", "l1"]);
});

test("a new learner begins with the initial test, then the first lesson", () => {
  expect(names(plan({ testFirst: true }))).toEqual(["test", "l1"]);
  expect(names(plan({ testFirst: true, dailyMinutes: 60 }))).toEqual(["test", "l1"]);
});

test("the review follows what waits, up to a humane number that fits the learner's minutes", () => {
  const count = (due: number, dailyMinutes: number | null = 45, reviewed = 0) => plan({ due, dailyMinutes, reviewed }).items.flatMap((item) => (item.kind === "review" ? item.count : []))[0] ?? 0;
  expect([10, 18, 40, 112].map((due) => count(due))).toEqual([10, 18, 40, 40]);
  expect([15, 30, null, 60].map((daily) => count(112, daily))).toEqual([15, 30, 30, 40]);
  expect(plan({ due: 112, dailyMinutes: 45 }).items[0]).toEqual({ kind: "review", count: 40, minutes: 20 });
  // What was answered today counts, so the day has an end.
  expect(count(97, 45, 15)).toBe(25);
  expect(plan({ due: 72, dailyMinutes: 45, reviewed: 40 })).toMatchObject({ waiting: 72, items: [{ kind: "lesson" }] });
  expect(plan({ due: 40 }).waiting).toBe(0);
  expect([1, 3, 4, 15].map(reviewMinutes)).toEqual([1, 2, 2, 8]);
});

test("the learner's minutes decide how many lessons, and there is always one", () => {
  expect(names(plan({ dailyMinutes: 15 }))).toEqual(["l1"]);
  expect(names(plan({ dailyMinutes: 45 }))).toEqual(["l1"]);
  expect(names(plan({ dailyMinutes: 60 }))).toEqual(["l1", "l2"]);
  // Fifteen phrases take eight minutes of the sixty.
  expect(names(plan({ dailyMinutes: 60, due: 15 }))).toEqual(["review", "l1", "l2"]);
  expect(names(plan({ dailyMinutes: 60, due: 15, lessons: [lesson("l1", 30), lesson("l2", 30)] }))).toEqual(["review", "l1"]);
  expect(plan({ dailyMinutes: 60, due: 15 }).minutes).toBe(58);
});

test("once the day's lesson is done, nothing more is asked, but more is offered", () => {
  expect(plan({ minutesDone: 25 })).toEqual({ items: [], minutes: 0, enough: true, more: lessons[0], waiting: 0 });
  expect(names(plan({ minutesDone: 25, due: 3 }))).toEqual(["review"]);
  expect(plan({ minutesDone: 25, dailyMinutes: 60 })).toMatchObject({ enough: false, more: null, minutes: 25 });
});

test("with every open lesson done there is only review, or nothing", () => {
  expect(plan({ lessons: [] })).toEqual({ items: [], minutes: 0, enough: false, more: null, waiting: 0 });
  // Nothing is left that could wait until tomorrow, so it isn't "enough for today".
  expect(plan({ lessons: [], minutesDone: 25 })).toEqual({ items: [], minutes: 0, enough: false, more: null, waiting: 0 });
  expect(names(plan({ lessons: [], due: 2 }))).toEqual(["review"]);
});

test("a long lesson is spread over days, and today holds the learner's share of it", () => {
  expect([[25, 30], [35, 30], [40, 30], [90, 30], [90, null], [25, 15], [120, 60]].map(([minutes, daily]) => daysFor(minutes!, daily))).toEqual([1, 1, 2, 3, 3, 2, 2]);
  const long = [lesson("l1", 90), lesson("l2")];
  expect(plan({ lessons: long, dailyMinutes: 30 })).toMatchObject({ minutes: 30, items: [{ kind: "lesson", lesson: { minutes: 90 } }] });
  expect(plan({ lessons: long, dailyMinutes: 30, due: 15 }).minutes).toBe(30);
  expect(plan({ lessons: long, dailyMinutes: 15, due: 15 }).minutes).toBe(18);
  // The end of one day's lesson leaves time for a share of the next.
  expect(plan({ lessons: long, dailyMinutes: 60, minutesDone: 25 })).toMatchObject({ enough: false, minutes: 35 });
  expect(plan({ lessons: long, dailyMinutes: 30, minutesDone: 25 })).toMatchObject({ enough: true, more: { id: "l1" } });
});
