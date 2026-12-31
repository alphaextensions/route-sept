import { expect, test } from "vitest";
import { planDay, reviewMinutes, type DayLesson } from "./day";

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

test("a review is one session, however many phrases wait", () => {
  expect(plan({ due: 40 }).items[0]).toEqual({ kind: "review", count: 15, minutes: 5 });
  expect([1, 3, 4, 15].map(reviewMinutes)).toEqual([1, 1, 2, 5]);
});

test("the learner's minutes decide how many lessons, and there is always one", () => {
  expect(names(plan({ dailyMinutes: 15 }))).toEqual(["l1"]);
  expect(names(plan({ dailyMinutes: 45 }))).toEqual(["l1"]);
  expect(names(plan({ dailyMinutes: 60 }))).toEqual(["l1", "l2"]);
  // Fifteen phrases take five minutes of the sixty.
  expect(names(plan({ dailyMinutes: 60, due: 15 }))).toEqual(["review", "l1", "l2"]);
  expect(names(plan({ dailyMinutes: 60, due: 15, lessons: [lesson("l1", 30), lesson("l2", 30)] }))).toEqual(["review", "l1"]);
  expect(plan({ dailyMinutes: 60, due: 15 }).minutes).toBe(55);
});

test("once the day's lesson is done, nothing more is asked, but more is offered", () => {
  expect(plan({ minutesDone: 25 })).toEqual({ items: [], minutes: 0, enough: true, more: lessons[0] });
  expect(names(plan({ minutesDone: 25, due: 3 }))).toEqual(["review"]);
  expect(plan({ minutesDone: 25, dailyMinutes: 60 })).toMatchObject({ enough: false, more: null, minutes: 25 });
});

test("with every open lesson done there is only review, or nothing", () => {
  expect(plan({ lessons: [] })).toEqual({ items: [], minutes: 0, enough: false, more: null });
  // Nothing is left that could wait until tomorrow, so it isn't "enough for today".
  expect(plan({ lessons: [], minutesDone: 25 })).toEqual({ items: [], minutes: 0, enough: false, more: null });
  expect(names(plan({ lessons: [], due: 2 }))).toEqual(["review"]);
});
