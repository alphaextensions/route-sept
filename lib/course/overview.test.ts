import { expect, test } from "vitest";
import type { LessonInfo, Module } from "./content";
import { courseOverview } from "./overview";
import type { Progress } from "./progress";

const moduleOf = (id: string, free: boolean): Module => ({
  id, title: id, summary: "", skill: "exam", level: "B1", free,
  lessons: ["l1", "l2", "check"].map((name): LessonInfo => ({
    id: `${id}-${name}`, kind: name === "check" ? "checkpoint" : "lesson", title: name, goal: "", moduleId: id, written: true, minutes: 20, markedSteps: 10,
  })),
});
const modules = [moduleOf("m01", true), moduleOf("m02", false)];
const base: Progress = { run: 1, step: 0, answers: {}, runFirstRight: null, runMarked: null, firstRight: null, marked: null, doneAt: null };
const done = (firstRight = 10): Progress => ({ ...base, step: 10, firstRight, marked: 10, doneAt: "2026-03-01T00:00:00Z" });
const begun = { ...base, step: 2 };
const overview = (progress: Record<string, Progress>, premium = false) => courseOverview(modules, new Map(Object.entries(progress)), premium);

test("a new learner starts with the first lesson, and the premium modules are locked", () => {
  const { modules: shown, current, done, total } = overview({});
  expect(current).toEqual({ id: "m01-l1", title: "l1", kind: "lesson", state: "new", moduleId: "m01" });
  expect([done, total]).toEqual([0, 6]);
  expect(shown.map(({ locked }) => locked)).toEqual([false, true]);
  expect(overview({}, true).modules.map(({ locked }) => locked)).toEqual([false, false]);
});

test("it goes on with a lesson that was begun before a new one, also out of order", () => {
  expect(overview({ "m01-l1": done() }).current?.id).toBe("m01-l2");
  expect(overview({ "m01-l1": done(), "m02-l2": begun }, true).current).toMatchObject({ id: "m02-l2", state: "begun" });
  // Not one that the learner can't open any more.
  expect(overview({ "m01-l1": done(), "m02-l2": begun }).current?.id).toBe("m01-l2");
});

test("a checkpoint counts as done once it is passed; until then it waits for the rest", () => {
  const most = { "m01-l1": done(), "m01-check": done(6) };
  const { modules: shown, current, done: count } = overview(most);
  expect(shown[0].lessons.map(({ state }) => state)).toEqual(["done", "new", "failed"]);
  expect([count, shown[0].done]).toEqual([1, 1]);
  expect(current?.id).toBe("m01-l2");
  expect(overview({ ...most, "m01-l2": done() }).current).toMatchObject({ id: "m01-check", state: "failed" });
  expect(overview({ ...most, "m01-l2": done(), "m01-check": done(7) })).toMatchObject({ current: null, done: 3 });
});

test("taking a finished lesson again doesn't make it unfinished", () => {
  expect(overview({ "m01-l1": { ...done(), run: 2, step: 1 } }).modules[0].lessons[0]).toMatchObject({ state: "done", result: { firstRight: 10, marked: 10 } });
});
