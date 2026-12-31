import type { LessonInfo, Module } from "./content";
import type { FocusSkill } from "./focus";
import type { Progress } from "./progress";
import { passed, type Result } from "./result";

/** `failed`: a checkpoint that was finished but not passed yet. */
export type LessonStanding = "new" | "begun" | "failed" | "done";
export type LessonRow = LessonInfo & {
  state: LessonStanding;
  /** The best run's result. */
  result: Result | null;
  /** Writing and speaking tasks that aren't done, in a lesson that is: skipped, or a text shorter than asked. */
  skipped: number;
  /** The writing and speaking tasks that are done, in the run at hand. */
  tasksDone: { writing: number; speaking: number };
  doneAt: string | null;
};
export type ModuleRow = Omit<Module, "lessons"> & { lessons: LessonRow[]; done: number; locked: boolean };

function rowOf(lesson: LessonInfo, progress: Progress | undefined): LessonRow {
  if (!progress) return { ...lesson, state: "new", result: null, skipped: 0, tasksDone: { writing: 0, speaking: 0 }, doneAt: null };
  const { doneAt, firstRight, marked, runMarked, answers } = progress;
  const result = firstRight !== null && marked !== null ? { firstRight, marked } : null;
  const did = lesson.tasks.filter((id) => answers[id]?.right);
  const writing = did.filter((id) => lesson.texts.includes(id)).length;
  const own = { ...lesson, tasksDone: { writing, speaking: did.length - writing }, doneAt };
  if (!doneAt) return { ...own, state: "begun", result, skipped: 0 };
  // Of the run that is done now. One that has begun again shows them at its end.
  const skipped = runMarked === null ? 0 : lesson.tasks.filter((id) => answers[id]?.right === false).length;
  return { ...own, skipped, state: lesson.kind === "checkpoint" && result && !passed(result) ? "failed" : "done", result };
}

const untouched = ({ lessons }: ModuleRow) => lessons.some(({ state }) => state === "new" || state === "begun");
/** The module that comes next because of the initial test: the skill's first, until its lessons are done. Null while module 1 isn't. */
export function focusModule(rows: ModuleRow[], focus: FocusSkill): string | null {
  if (!rows.length || untouched(rows[0])) return null;
  const first = rows.find(({ skill }) => skill === focus);
  return first && !first.locked && untouched(first) ? first.id : null;
}

/** Whether the plan goes to the first module of the skill once module 1 is over. */
export function focusLater(rows: ModuleRow[], focus: FocusSkill): boolean {
  const first = rows.find(({ skill }) => skill === focus);
  return rows.length > 0 && untouched(rows[0]) && !!first && !first.locked && untouched(first);
}

/** What the learner has done in the lessons and checkpoints of each skill, by their best results. In the order of the course. */
export function skillResults(rows: ModuleRow[]) {
  return [...new Set(rows.map(({ skill }) => skill))].map((skill) => {
    const lessons = rows.filter((module) => module.skill === skill).flatMap((module) => module.lessons);
    const count = (kind: LessonInfo["kind"]) => {
      const all = lessons.filter((lesson) => lesson.kind === kind);
      return { done: all.filter(({ state }) => state === "done").length, total: all.length };
    };
    const results = lessons.flatMap(({ result }) => result ?? []);
    return {
      skill, lessons: count("lesson"), checkpoints: count("checkpoint"),
      right: results.reduce((sum, { firstRight }) => sum + firstRight, 0), marked: results.reduce((sum, { marked }) => sum + marked, 0),
    };
  });
}

/** The writing and speaking tasks of the whole course, whatever module they stand in. */
export function taskCounts(rows: ModuleRow[]) {
  const lessons = rows.flatMap((module) => module.lessons);
  const sum = (count: (row: LessonRow) => number) => lessons.reduce((all, row) => all + count(row), 0);
  return {
    writing: { done: sum(({ tasksDone }) => tasksDone.writing), total: sum(({ texts }) => texts.length) },
    speaking: { done: sum(({ tasksDone }) => tasksDone.speaking), total: sum(({ tasks, texts }) => tasks.length - texts.length) },
    toFinish: sum(({ skipped }) => skipped),
  };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** What was finished for the first time in the last seven days, and before that. With its best results: the first ones aren't kept. */
export function overTime(rows: ModuleRow[], now: Date) {
  const finished = rows.flatMap((module) => module.lessons).filter(({ doneAt }) => doneAt !== null);
  const sum = (those: LessonRow[]) => ({
    lessons: those.length,
    right: those.reduce((all, { result }) => all + (result?.firstRight ?? 0), 0),
    marked: those.reduce((all, { result }) => all + (result?.marked ?? 0), 0),
  });
  const isNew = ({ doneAt }: LessonRow) => Date.parse(doneAt!) > now.getTime() - WEEK_MS;
  return { week: sum(finished.filter(isNew)), before: sum(finished.filter((row) => !isNew(row))) };
}

/**
 * The course as this learner has it. `current` is the one to go on with: a lesson that was begun, else the first new one,
 * else a checkpoint to pass. Null when everything that is open is done. `focus`: the skill that the initial test found weakest.
 * Everyone starts with the first module; right after it comes the first module of that skill.
 */
export function courseOverview(modules: Module[], progress: Map<string, Progress>, premium: boolean, focus: FocusSkill | null = null) {
  const rows = modules.map((module): ModuleRow => {
    const lessons = module.lessons.filter(({ written }) => written).map((lesson) => rowOf(lesson, progress.get(lesson.id)));
    return { ...module, lessons, done: lessons.filter(({ state }) => state === "done").length, locked: !module.free && !premium };
  });
  const target = focus && focusModule(rows, focus);
  const open = rows.filter(({ locked }) => !locked).flatMap(({ lessons }) => lessons);
  const first = (wanted: LessonStanding) => open.find(({ state }) => state === wanted);
  const next = first("begun") ?? open.find(({ state, moduleId }) => state === "new" && moduleId === target) ?? first("new") ?? first("failed");
  return {
    modules: rows,
    current: next ? { id: next.id, title: next.title, kind: next.kind, state: next.state, moduleId: next.moduleId } : null,
    done: rows.reduce((sum, { done }) => sum + done, 0),
    total: rows.reduce((sum, { lessons }) => sum + lessons.length, 0),
  };
}
