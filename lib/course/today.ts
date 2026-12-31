import "server-only";
import { shownOf, type Shown } from "@/components/course/behind";
import { getSettings, type Settings } from "@/lib/account/service";
import { latestCheck, latestFinishedCheck } from "@/lib/checks/service";
import { hasPremium } from "./access";
import { dueDays } from "./cards";
import { course, getLesson } from "./content";
import type { DayLesson } from "./day";
import { courseOverview, type LessonRow, type LessonStanding } from "./overview";
import { today, type Plan } from "./plan";
import { getProgress, type Progress } from "./progress";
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
  finished: { title: string; minutes: number; doneAt: string }[];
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
  const rows = modules.flatMap((module) =>
    module.lessons.map((lesson) => ({ ...lesson, moduleTitle: module.title, locked: module.locked })),
  );
  const open = new Set(rows.filter(({ locked }) => !locked).map(({ id }) => id));
  const doneIds = new Set(rows.filter(({ state }) => state === "done").map(({ id }) => id));

  // As on the course page: what was begun, then what is new, then checkpoints to pass.
  const lessons = (["begun", "new", "failed"] as const)
    .flatMap((wanted) => rows.filter(({ state, locked }) => state === wanted && !locked).map((row) => ({ ...row, state: wanted })))
    .slice(0, LESSONS)
    .map((row): DayLesson => {
      const { id, kind, title, goal, moduleTitle, state } = row;
      return { id, kind, title, goal, moduleTitle, state, minutes: minutesLeft(row, progress.get(id), state) };
    });
  const finished = rows.flatMap(({ id, title, moduleTitle, kind, minutes }) => {
    const doneAt = progress.get(id)?.doneAt;
    if (!doneAt || Date.parse(doneAt) < now.getTime() - 2 * DAY_MS) return [];
    return [{ title: kind === "checkpoint" ? `Checkpoint: ${moduleTitle}` : title, minutes: minutes!, doneAt }];
  });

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
    test: finishedCheck ? null : latest ? "begun" : "new",
    testFirst: !finishedCheck && progress.size === 0,
    shown: shownOf(progress),
  };
}
