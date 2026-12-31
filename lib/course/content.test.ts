import { describe, expect, test } from "vitest";
import outline from "@/content/course/course.json";
import { testCheckpoint, testLesson } from "@/content/course/test-lesson";
import { course, lessonOrder, loadCourse } from "./content";

describe("the course as bundled", () => {
  test("has every lesson in the order of course.json, which isn't the order of the ids", () => {
    const expected = course.modules.flatMap(({ id }) => [1, 2, 3, 4].map((n) => `${id}-l${n}`).concat(`${id}-check`));
    expect(lessonOrder).toEqual(expected);
    expect(new Set(lessonOrder).size).toBe(lessonOrder.length);
    expect(lessonOrder.slice(0, 6)).toEqual(["m01-l1", "m01-l2", "m01-l3", "m01-l4", "m01-check", "m02-l1"]);
    expect(lessonOrder.at(-1)).toBe("m12-check");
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
      id: "m01-l1", kind: "lesson", moduleId: "m01", written: true, minutes: 25, markedSteps: 7, tasks: ["w1", "s1"],
      title: outline.modules[0].lessons[0].title, goal: outline.modules[0].lessons[0].goal,
    });
    expect(some.getLesson("m01-l1")).toEqual({ ...first, steps: lesson.steps, phrases: lesson.phrases });
  });

  test("the module ends with its checkpoint", () => {
    expect(last).toEqual({
      id: "m01-check", kind: "checkpoint", moduleId: "m01", written: true, minutes: 15, markedSteps: 12, tasks: [],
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
