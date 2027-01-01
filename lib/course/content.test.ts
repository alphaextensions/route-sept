import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import outline from "@/content/course/course.json";
import { testCheckpoint, testLesson, testPaper } from "@/content/course/test-lesson";
import { course, getLesson, lessonOrder, loadCourse, withReplies } from "./content";

describe("the course as bundled", () => {
  test("has every lesson in the order of course.json, which isn't the order of the ids", () => {
    const expected = course.modules.flatMap(({ id }) => [1, 2, 3, 4].map((n) => `${id}-l${n}`).concat(`${id}-check`));
    expect(lessonOrder).toEqual(expected);
    expect(new Set(lessonOrder).size).toBe(lessonOrder.length);
    expect(lessonOrder.slice(0, 6)).toEqual(["m01-l1", "m01-l2", "m01-l3", "m01-l4", "m01-check", "m02-l1"]);
    expect(lessonOrder.at(-1)).toBe("m12-check");
  });

  test("knows which module has an examiner who replies in task 2", () => {
    const { number, lesson } = withReplies!;
    expect(course.modules[number - 1].lessons.map(({ id }) => id)).toContain(lesson);
    expect(getLesson(lesson)!.steps.some((step) => step.type === "speak" && step.task === 2 && step.questions?.length)).toBe(true);
    expect(loadCourse({ course: outline, lessons: {} }).withReplies).toBeNull();
  });

  test("opens only the first module for free", () => {
    expect(course.modules.filter((module) => module.free).map((module) => module.id)).toEqual(["m01"]);
  });
});

describe("with some lessons written", () => {
  const lesson = testLesson("m01-l1");
  const checkpoint = testCheckpoint("m01-check");
  const some = loadCourse({ course: outline, lessons: { "m01-l1": lesson, "m01-check": checkpoint } });
  const [first, second, , , last] = some.course.modules[0].lessons;

  test("a written lesson has its minutes and marked steps", () => {
    expect(first).toEqual({
      id: "m01-l1", kind: "lesson", moduleId: "m01", written: true, minutes: 25, markedSteps: 7, tasks: ["w1", "s1"], texts: ["w1"],
      title: outline.modules[0].lessons[0].title, goal: outline.modules[0].lessons[0].goal,
    });
    expect(some.getLesson("m01-l1")).toEqual({ ...first, steps: lesson.steps, phrases: lesson.phrases });
  });

  test("the module ends with its checkpoint", () => {
    expect(last).toEqual({
      id: "m01-check", kind: "checkpoint", moduleId: "m01", written: true, minutes: 15, markedSteps: 12, tasks: [], texts: [],
      title: "Checkpoint", goal: "Check what you have learned in “Start here”.",
    });
    expect(some.getLesson("m01-check")?.steps).toEqual(checkpoint.steps);
  });

  test("an unwritten lesson is listed but can't be opened", () => {
    expect(second).toMatchObject({ id: "m01-l2", written: false, minutes: null, markedSteps: 0 });
    expect(some.getLesson("m01-l2")).toBeUndefined();
  });

  test("the outline carries no lesson content", () => {
    expect(JSON.stringify(some.course)).not.toContain("steps\"");
  });

  test("an unknown id gives undefined", () => {
    expect(some.getLesson("m99-l1")).toBeUndefined();
    expect(some.getLesson("constructor")).toBeUndefined();
  });
});

test("works with no lesson written", () => {
  const none = loadCourse({ course: outline, lessons: {} });
  expect(none.lessonOrder).toHaveLength(outline.modules.length * 5);
  const at = (id: string) => none.lessonOrder.indexOf(id);
  expect(at("m13-l1")).toBe(at("m11-check") + 1);
  expect(at("m12-l1")).toBe(at("m18-check") + 1);
  expect(none.course.modules.flatMap((module) => module.lessons).some((lesson) => lesson.written)).toBe(false);
});

test("refuses a bundle with a broken lesson", () => {
  expect(() => loadCourse({ course: outline, lessons: { "m01-l1": { ...testLesson(), steps: [] } } })).toThrow();
});

describe("mock exams", () => {
  const skills = ["listening", "reading", "writing", "speaking"];
  const papers = Object.fromEntries(skills.map((skill) => [`x01-${skill}`, testPaper(`x01-${skill}`)]));
  const load = (papers: object) => loadCourse({ course: outline, lessons: {}, papers });

  test("one appears once its four papers are written, without their content in the outline", () => {
    const { course, getPaper, getLesson, lessonOrder } = load(papers);
    expect(course.mocks).toEqual([{
      ...outline.mocks.find(({ id }) => id === "x01"),
      papers: skills.map((skill, i) => ({ id: `x01-${skill}`, skill, minutes: [35, 60, 60, 12][i] })),
    }]);
    expect(getPaper("x01-reading")).toMatchObject({ mockId: "x01", skill: "reading", minutes: 60, phrases: [], steps: papers["x01-reading"].steps });
    // A paper is no lesson, so nothing that counts lessons counts it.
    expect(getLesson("x01-reading")).toBeUndefined();
    expect(lessonOrder).not.toContain("x01-reading");
    const three = Object.fromEntries(Object.entries(papers).slice(0, 3));
    expect(load(three).course.mocks).toEqual([]);
    expect(load(three).getPaper("x01-reading")).toBeUndefined();
  });

  test("they stand in the order of the course, not of their ids", () => {
    const both = { ...papers, ...Object.fromEntries(skills.map((skill) => [`x02-${skill}`, testPaper(`x02-${skill}`)])) };
    const mocks = [{ id: "x01", title: "The later one", after: "m12" }, { id: "x02", title: "The earlier one", after: "m08" }];
    expect(loadCourse({ course: { ...outline, mocks }, lessons: {}, papers: both }).course.mocks.map(({ id }) => id)).toEqual(["x02", "x01"]);
  });

  test("the guide names every mock exam of the outline", () => {
    const guide = readFileSync("content/course/GUIDE.md", "utf8").split("## Mock exams")[1];
    for (const { id } of outline.mocks) expect(guide).toContain(`\`${id}\``);
  });

  test("every mock exam of the outline is written", () => {
    expect(course.mocks.map(({ id }) => id)).toEqual(outline.mocks.map(({ id }) => id));
  });
});

test("the other right forms of a phrase are found by its card", () => {
  const lesson = testLesson("m01-l1");
  const [first, ...rest] = lesson.phrases;
  const { alsoOf } = loadCourse({ course: outline, lessons: { "m01-l1": { ...lesson, phrases: [{ ...first, also: ["Une autre forme."] }, ...rest] } } });
  const card = (fr: string) => createHash("md5").update(fr).digest("hex");
  expect(alsoOf(card(first.fr))).toEqual(["Une autre forme."]);
  expect(alsoOf(card(rest[0].fr))).toBeUndefined();
});
