// Reads and checks the course files, for check-course.ts, build-course.ts and outline.ts.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { courseFile, lessonFile, paperFile, tooLong, type CourseFile, type LessonFile, type PaperFile } from "../content/course/schema.ts";
import { paperSkills } from "../content/course/steps.ts";

export const courseFolder = fileURLToPath(new URL("../content/course", import.meta.url));

type Result = {
  course?: CourseFile;
  lessons: Record<string, LessonFile>;
  /** The papers of the mock exams. */
  papers: Record<string, PaperFile>;
  /** Lessons and papers in the outline without a file. */
  missing: string[];
  /** One line each, naming the file. */
  problems: string[];
};

/** The outline alone, without its lessons. */
export const readOutline = (folder: string): Result => readCourse(folder, folder, [], false);

/** `only` keeps to the lessons and papers whose id starts with one of these, such as "m02" or "x01". Empty means all. */
export function readCourse(folder: string, lessonsFolder = join(folder, "lessons"), only: string[] = [], withLessons = true): Result {
  const result: Result = { lessons: {}, papers: {}, missing: [], problems: [] };
  function report(file: string, issues: { path: PropertyKey[]; message: string }[]) {
    for (const { path, message } of issues) result.problems.push(`${file}: ${path.join(".") || "(root)"}: ${message}`);
  }
  function read(path: string, file: string): unknown {
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
      report(file, [{ path: [], message: `not valid JSON: ${(error as Error).message}` }]);
      return undefined;
    }
  }

  const outline = read(join(folder, "course.json"), "course.json");
  if (outline === undefined) return result;
  const course = courseFile.safeParse(outline);
  if (!course.success) {
    report("course.json", course.error.issues);
    return result;
  }
  result.course = course.data;
  if (!withLessons) return result;

  const levels = new Map(course.data.modules.map(({ id, level }) => [id, level]));
  const isWanted = (id: string) => !only.length || only.some((start) => id.startsWith(start));
  const ids = course.data.modules.flatMap((module) => [...module.lessons.map((lesson) => lesson.id), `${module.id}-check`]);
  const papers = new Set(course.data.mocks.flatMap(({ id }) => paperSkills.map((skill) => `${id}-${skill}`)));
  ids.push(...papers);
  const wanted = ids.filter(isWanted);
  for (const start of only) {
    if (!ids.some((id) => id.startsWith(start))) result.problems.push(`No lesson starts with "${start}".`);
  }
  for (const id of wanted) {
    const file = `lessons/${id}.json`;
    const path = join(lessonsFolder, `${id}.json`);
    if (!existsSync(path)) {
      result.missing.push(id);
      continue;
    }
    const raw = read(path, file);
    if (raw === undefined) continue;
    if (papers.has(id)) {
      const paper = paperFile.safeParse(raw);
      if (!paper.success) report(file, paper.error.issues);
      else if (paper.data.id !== id) report(file, [{ path: ["id"], message: `Expected "${id}"` }]);
      else result.papers[id] = paper.data;
      continue;
    }
    const lesson = lessonFile.safeParse(raw);
    if (!lesson.success) report(file, lesson.error.issues);
    else if (lesson.data.id !== id) report(file, [{ path: ["id"], message: `Expected "${id}"` }]);
    else {
      result.lessons[id] = lesson.data;
      report(file, tooLong(lesson.data.steps, levels.get(id.slice(0, 3))!));
    }
  }
  // Git doesn't keep an empty folder, so there may be none before the first lesson.
  for (const name of existsSync(lessonsFolder) ? readdirSync(lessonsFolder) : []) {
    if (name.endsWith(".json") && isWanted(name) && !ids.includes(name.slice(0, -5))) {
      report(`lessons/${name}`, [{ path: [], message: "not in course.json" }]);
    }
  }
  return result;
}
