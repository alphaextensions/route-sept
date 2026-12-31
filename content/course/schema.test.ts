import { describe, expect, test } from "vitest";
import rawCourse from "./course.json";
import { courseFile, isMarked, lessonFile, type LessonFile, type Step } from "./schema";
import { testCheckpoint, testLesson } from "./test-lesson";

function issues(lesson: LessonFile) {
  return lessonFile.safeParse(lesson).error?.issues.map(({ path, message }) => `${path.join(".")}: ${message}`) ?? [];
}
function withStep<T extends Step["type"]>(type: T, change: Partial<Extract<Step, { type: T }>>) {
  const lesson = testLesson();
  const index = lesson.steps.findIndex((step) => step.type === type);
  Object.assign(lesson.steps[index], change);
  return { lesson, index };
}

describe("a lesson file", () => {
  test("passes with one step of every type", () => {
    const lesson = testLesson();
    expect(issues(lesson)).toEqual([]);
    expect(new Set(lesson.steps.map((step) => step.type)).size).toBe(11);
    expect(lesson.steps.filter(isMarked).map((step) => step.type)).toEqual(["choice", "gap", "order", "match", "dictation", "listen", "read"]);
  });

  test("fails when two steps share an id", () => {
    const { lesson, index } = withStep("tip", { id: "e1" });
    expect(issues(lesson)).toEqual([`steps.${index}.id: Duplicate step id "e1"`]);
  });

  test("fails when a gap sentence has two gaps", () => {
    const { lesson, index } = withStep("gap", { sentence: "Je ___ ___ là." });
    expect(issues(lesson)).toEqual([`steps.${index}.sentence: needs exactly one ___`]);
  });

  test("fails with 5 marked steps", () => {
    const lesson = testLesson();
    lesson.steps = lesson.steps.filter((step) => step.type !== "order" && step.type !== "match");
    expect(issues(lesson)).toEqual(["steps: A lesson needs at least 6 marked steps"]);
  });

  test.each(["choice", "listen", "read"] as const)("fails when a %s step repeats an option", (type) => {
    const { lesson, index } = withStep(type, { options: ["Un", "Deux", "Un ", "Quatre"] });
    expect(issues(lesson)).toEqual([`steps.${index}.options: Two options are the same`]);
  });

  test("fails when a match step repeats a left item", () => {
    const { lesson, index } = withStep("match", {
      pairs: [{ left: "un", right: "one" }, { left: "un", right: "two" }, { left: "trois", right: "three" }, { left: "quatre", right: "four" }],
    });
    expect(issues(lesson)).toEqual([`steps.${index}.pairs: Two left items are the same`]);
  });

  test("fails when a writing task's least words exceed its most", () => {
    const { lesson, index } = withStep("write", { minWords: 120, maxWords: 60 });
    expect(issues(lesson)).toEqual([`steps.${index}.maxWords: maxWords is below minWords`]);
  });
});

describe("a checkpoint file", () => {
  test("passes with only marked steps", () => {
    expect(issues(testCheckpoint())).toEqual([]);
  });

  test("fails with an explain step", () => {
    const checkpoint = testCheckpoint();
    checkpoint.steps.push(testLesson().steps[0]);
    expect(issues(checkpoint)).toEqual(["steps: A checkpoint has only marked steps"]);
  });
});

describe("the course outline", () => {
  test("course.json passes", () => {
    expect(courseFile.safeParse(rawCourse).success).toBe(true);
  });

  test("fails when a lesson is out of order", () => {
    const course = structuredClone(rawCourse);
    course.modules[0].lessons.reverse();
    expect(courseFile.safeParse(course).error?.issues[0]).toMatchObject({ path: ["modules", 0, "lessons", 0, "id"], message: "Expected m01-l1" });
  });

  test("fails when two modules share an id", () => {
    const course = structuredClone(rawCourse);
    course.modules[1] = course.modules[0];
    expect(courseFile.safeParse(course).error?.issues).toMatchObject([{ path: ["modules", 1, "id"], message: 'Duplicate module id "m01"' }]);
  });
});
