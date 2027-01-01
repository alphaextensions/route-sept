import outline from "@/content/course/course.json";
import { testCheckpoint, testLesson, testPaper } from "@/content/course/test-lesson";

/** The real outline with two free lessons, one premium lesson and one mock exam written. Tests of the services load it in place of the course. */
export const testBundle = {
  course: outline,
  lessons: { "m01-l1": testLesson("m01-l1"), "m01-check": testCheckpoint("m01-check"), "m02-l1": testLesson("m02-l1") },
  papers: Object.fromEntries(["listening", "reading", "writing", "speaking"].map((skill) => [`x01-${skill}`, testPaper(`x01-${skill}`)])),
};
