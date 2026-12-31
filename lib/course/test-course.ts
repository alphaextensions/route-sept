import outline from "@/content/course/course.json";
import { testCheckpoint, testLesson } from "@/content/course/test-lesson";

/** The real outline with two free lessons and one premium lesson written. Tests of the services load it in place of the course. */
export const testBundle = {
  course: outline,
  lessons: { "m01-l1": testLesson("m01-l1"), "m01-check": testCheckpoint("m01-check"), "m02-l1": testLesson("m02-l1") },
};
