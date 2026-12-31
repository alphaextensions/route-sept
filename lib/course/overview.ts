import type { LessonInfo, Module } from "./content";
import type { Progress } from "./progress";
import { passed, type Result } from "./result";

/** `failed`: a checkpoint that was finished but not passed yet. */
export type LessonStanding = "new" | "begun" | "failed" | "done";
export type LessonRow = LessonInfo & {
  state: LessonStanding;
  /** The best run's result. */
  result: Result | null;
};
export type ModuleRow = Omit<Module, "lessons"> & { lessons: LessonRow[]; done: number; locked: boolean };

function rowOf(lesson: LessonInfo, progress: Progress | undefined): LessonRow {
  if (!progress) return { ...lesson, state: "new", result: null };
  const { doneAt, firstRight, marked } = progress;
  const result = firstRight !== null && marked !== null ? { firstRight, marked } : null;
  if (!doneAt) return { ...lesson, state: "begun", result };
  return { ...lesson, state: lesson.kind === "checkpoint" && result && !passed(result) ? "failed" : "done", result };
}

/**
 * The course as this learner has it. `current` is the one to go on with: a lesson that was begun, else the first new one,
 * else a checkpoint to pass. Null when everything that is open is done.
 */
export function courseOverview(modules: Module[], progress: Map<string, Progress>, premium: boolean) {
  const rows = modules.map((module): ModuleRow => {
    const lessons = module.lessons.filter(({ written }) => written).map((lesson) => rowOf(lesson, progress.get(lesson.id)));
    return { ...module, lessons, done: lessons.filter(({ state }) => state === "done").length, locked: !module.free && !premium };
  });
  const open = rows.filter(({ locked }) => !locked).flatMap(({ lessons }) => lessons);
  const first = (wanted: LessonStanding) => open.find(({ state }) => state === wanted);
  const next = first("begun") ?? first("new") ?? first("failed");
  return {
    modules: rows,
    current: next ? { id: next.id, title: next.title, kind: next.kind, state: next.state, moduleId: next.moduleId } : null,
    done: rows.reduce((sum, { done }) => sum + done, 0),
    total: rows.reduce((sum, { lessons }) => sum + lessons.length, 0),
  };
}
