import { expect, test } from "vitest";
import type { LessonInfo, Module } from "./content";
import { courseOverview, focusLater, overTime, skillResults, taskCounts } from "./overview";
import type { Progress } from "./progress";

const moduleOf = (id: string, free: boolean, skill: Module["skill"] = "exam"): Module => ({
  id, title: id, summary: "", skill, level: "B1", free,
  lessons: ["l1", "l2", "check"].map((name): LessonInfo => ({
    id: `${id}-${name}`, kind: name === "check" ? "checkpoint" : "lesson", title: name, goal: "", moduleId: id, written: true, minutes: 20, markedSteps: 10, tasks: ["w1", "s1"], texts: ["w1"],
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

test("after module 1 the plan goes to the first module of the weakest skill, then back to the order", () => {
  const four = [moduleOf("m01", true), moduleOf("m02", false, "listening"), moduleOf("m03", false, "reading"), moduleOf("m04", false, "reading")];
  const all = (id: string) => ({ [`${id}-l1`]: done(), [`${id}-l2`]: done(), [`${id}-check`]: done() });
  const next = (progress: Record<string, Progress>, premium = true) => courseOverview(four, new Map(Object.entries(progress)), premium, "reading").current?.id;
  expect(next({})).toBe("m01-l1");
  expect(next({ "m01-l1": done(), "m01-l2": done() })).toBe("m01-check");
  expect(next(all("m01"))).toBe("m03-l1");
  // A checkpoint that wasn't passed doesn't hold the learner back.
  expect(next({ ...all("m01"), "m01-check": done(3) })).toBe("m03-l1");
  // What was begun comes before it.
  expect(next({ ...all("m01"), "m02-l1": begun })).toBe("m02-l1");
  expect(next({ ...all("m01"), "m03-l1": done() })).toBe("m03-l2");
  expect(next({ ...all("m01"), ...all("m03") })).toBe("m02-l1");
  // Without premium that module is locked.
  expect(next(all("m01"), false)).toBeUndefined();
});

test("skipped tasks count in a finished lesson, until they are done", () => {
  const skipped = { right: false, tries: 1 };
  const row = (answers: Progress["answers"], changes: Partial<Progress> = {}) =>
    overview({ "m01-l1": { ...done(), runFirstRight: 10, runMarked: 10, answers, ...changes } }).modules[0].lessons[0].skipped;
  expect(row({ w1: skipped, s1: skipped })).toBe(2);
  expect(row({ w1: { right: true, tries: 2 }, s1: skipped, c1: skipped })).toBe(1);
  expect(row({ s1: skipped }, { runMarked: null })).toBe(0);
});

test("results by skill add up the best runs of its lessons and checkpoints", () => {
  const rows = courseOverview([moduleOf("m01", true), moduleOf("m02", false, "reading"), moduleOf("m03", false, "reading")], new Map(Object.entries({
    "m02-l1": done(8), "m02-check": done(6), "m03-l1": done(9), "m03-l2": begun,
  })), true).modules;
  expect(skillResults(rows)).toEqual([
    { skill: "exam", lessons: { done: 0, total: 2 }, checkpoints: { done: 0, total: 1 }, right: 0, marked: 0 },
    { skill: "reading", lessons: { done: 2, total: 4 }, checkpoints: { done: 0, total: 2 }, right: 23, marked: 30 },
  ]);
});

test("texts and recordings are counted as tasks, apart from the exercises", () => {
  const [did, not] = [{ right: true, tries: 1 }, { right: false, tries: 1 }];
  const { modules: rows } = overview({
    "m01-l1": { ...done(), runFirstRight: 10, runMarked: 10, answers: { c1: did, w1: not, s1: did } },
    "m01-l2": { ...begun, answers: { w1: did } },
  });
  expect(taskCounts(rows)).toEqual({ writing: { done: 1, total: 6 }, speaking: { done: 1, total: 6 }, toFinish: 1 });
});

test("the last seven days stand beside what came before", () => {
  const at = (doneAt: string, firstRight: number) => ({ ...done(firstRight), doneAt });
  const { modules: rows } = overview({ "m01-l1": at("2026-03-01T12:00:00Z", 6), "m01-l2": at("2026-03-09T12:00:00Z", 9), "m01-check": at("2026-03-10T12:00:00Z", 8), "m02-l1": begun });
  expect(overTime(rows, new Date("2026-03-10T13:00:00Z"))).toEqual({ week: { lessons: 2, right: 17, marked: 20 }, before: { lessons: 1, right: 6, marked: 10 } });
  expect(overTime([], new Date())).toEqual({ week: { lessons: 0, right: 0, marked: 0 }, before: { lessons: 0, right: 0, marked: 0 } });
});

test("the plan goes to the weaker skill later only while module 1 is still to do and that module is open and new", () => {
  const course = [moduleOf("m01", true), moduleOf("m03", false, "reading")];
  const later = (progress: Record<string, Progress>, premium = true) =>
    focusLater(courseOverview(course, new Map(Object.entries(progress)), premium).modules, "reading");
  const reading = { "m03-l1": done(), "m03-l2": done(), "m03-check": done() };
  expect(later({})).toBe(true);
  expect(later({}, false)).toBe(false);
  // Module 1 has only its checkpoint to pass, and the other module is over: nothing is left to go to.
  expect(later({ "m01-l1": done(), "m01-l2": done(), "m01-check": done(2), ...reading })).toBe(false);
  expect(later({ "m01-l1": done(), ...reading })).toBe(false);
});
