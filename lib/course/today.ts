import "server-only";
import { shownOf, type Shown } from "@/components/course/behind";
import { getSettings, type Settings } from "@/lib/account/service";
import { latestCheck, latestFinishedCheck } from "@/lib/checks/service";
import { hasPremium } from "./access";
import { dueDays } from "./cards";
import { course, getLesson } from "./content";
import type { DayLesson } from "./day";
import { focusSkill, modulesFor, type FocusSkill } from "./focus";
import { mockRows } from "./mocks";
import { courseOverview, focusLater, focusModule, type LessonRow, type LessonStanding } from "./overview";
import { today, type Plan } from "./plan";
import { getProgress, type Progress } from "./progress";
import type { Result } from "./result";
import { dueBy, nearDays, type DueDay } from "./review";

const DAY_MS = 24 * 60 * 60 * 1000;
/** As many as fit in the longest day: an hour of checkpoints. */
const LESSONS = 4;

/** Everything the daily page needs. The page's browser picks the learner's own day out of `plans`. */
export type TodayData = Settings & {
  /** The server's day, for a browser that can't say its own. */
  serverDay: string;
  /** By day, for each day that it can be for the learner now. */
  plans: Record<string, Plan>;
  dueDays: DueDay[];
  /** The next open lessons, the one to go on with first. */
  lessons: DayLesson[];
  /** Lessons finished in the last two days. */
  finished: { title: string; minutes: number; doneAt: string; /** A checkpoint that wasn't passed. */ failed?: Result }[];
  /** Lessons with writing or speaking tasks that were skipped. */
  skipped: { id: string; title: string; count: number }[];
  /** The skill that the initial test found weakest, while its modules aren't all done. `next`: the plan goes to the first of them now. */
  focus: { skill: FocusSkill; modules: { number: number; title: string; locked: boolean }[]; next: boolean; /** Module 1 isn't done yet. */ later: boolean } | null;
  /** The first whole practice exam that is open, comes after a module that is done, and has papers left. */
  mock: { id: string; title: string; done: number; total: number } | null;
  /** The initial test: never begun, begun, or finished once (null). */
  test: "new" | "begun" | null;
  /** The learner has done nothing yet, so the test comes before the course. */
  testFirst: boolean;
  /** What all this was made from, for the page to know when it is behind. */
  shown: Shown;
};

/** What is left of a lesson, by its steps. */
function minutesLeft({ id, minutes }: LessonRow, progress: Progress | undefined, state: LessonStanding): number {
  const steps = getLesson(id)!.steps.length;
  const share = state === "begun" ? 1 - Math.min(progress!.step, steps) / steps : 1;
  return Math.max(1, Math.ceil(minutes! * share));
}

export async function loadToday(userId: string, now = new Date()): Promise<TodayData> {
  const [progress, premium, settings, days, latest] = await Promise.all([
    getProgress(userId), hasPremium(userId, now), getSettings(userId), dueDays(userId), latestCheck(userId, now),
  ]);
  const finishedCheck = latest?.finishedAt ? latest : latest && (await latestFinishedCheck(userId));
  const { modules } = courseOverview(course.modules, progress, premium);
  const skill = focusSkill(finishedCheck);
  const target = skill && focusModule(modules, skill);
  const rows = modules.flatMap((module) =>
    module.lessons.map((lesson) => ({ ...lesson, moduleTitle: module.title, locked: module.locked })),
  );
  const open = new Set(rows.filter(({ locked }) => !locked).map(({ id }) => id));
  const doneIds = new Set(rows.filter(({ state }) => state === "done").map(({ id }) => id));

  /** What was begun, then the module that the initial test points at. */
  const rank = ({ state, moduleId }: { state: LessonStanding; moduleId: string }) => (state === "begun" ? 0 : state === "new" && moduleId === target ? 1 : 2);
  // As on the course page: what was begun, then what is new, then checkpoints to pass.
  const lessons = (["begun", "new", "failed"] as const)
    .flatMap((wanted) => rows.filter(({ state, locked }) => state === wanted && !locked).map((row) => ({ ...row, state: wanted })))
    // The sort keeps the order of the rest.
    .sort((one, two) => rank(one) - rank(two))
    .slice(0, LESSONS)
    .map((row): DayLesson => {
      const { id, kind, title, goal, moduleTitle, state } = row;
      return { id, kind, title, goal, moduleTitle, state, minutes: minutesLeft(row, progress.get(id), state) };
    });
  const finished = rows.flatMap(({ id, title, moduleTitle, kind, minutes, state, result }) => {
    const doneAt = progress.get(id)?.doneAt;
    if (!doneAt || Date.parse(doneAt) < now.getTime() - 2 * DAY_MS) return [];
    return [{ title: kind === "checkpoint" ? `Checkpoint: ${moduleTitle}` : title, minutes: minutes!, doneAt, ...(state === "failed" && { failed: result! }) }];
  });
  const passed = new Set(modules.filter(({ done, lessons, locked }) => !locked && lessons.length > 0 && done === lessons.length).map(({ id }) => id));
  const mock = premium ? mockRows(course.mocks, progress).find(({ after, done, papers }) => passed.has(after) && done < papers.length) : undefined;
  const taught = skill ? modulesFor(modules, skill) : [];

  const planFor = (day: string) =>
    today({
      lessons: rows.map((row) => ({ id: row.id, minutes: minutesLeft(row, progress.get(row.id), row.state) })),
      done: doneIds, open: (id) => open.has(id), dueCards: dueBy(days, day), now: day, ...settings,
    });
  const near = nearDays(now);
  return {
    ...settings,
    serverDay: near[1],
    plans: Object.fromEntries(near.map((day) => [day, planFor(day)])),
    dueDays: days,
    lessons,
    finished,
    skipped: rows.filter(({ skipped, locked }) => skipped > 0 && !locked).map(({ id, title, skipped }) => ({ id, title, count: skipped })),
    focus: skill && taught.some(({ done, lessons }) => done < lessons.length)
      ? { skill, modules: taught.map(({ number, title, locked }) => ({ number, title, locked })), next: target !== null, later: focusLater(modules, skill) }
      : null,
    mock: mock ? { id: mock.id, title: mock.title, done: mock.done, total: mock.papers.length } : null,
    test: finishedCheck ? null : latest ? "begun" : "new",
    testFirst: !finishedCheck && progress.size === 0,
    shown: shownOf(progress),
  };
}
