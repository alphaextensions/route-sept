import "server-only";
import { shownOf, type Shown } from "@/components/course/behind";
import type { LeftModule } from "@/components/course/LeaveOut";
import { getLeftOut, getSettings, type Settings } from "@/lib/account/service";
import { latestCheck, latestFinishedCheck } from "@/lib/checks/service";
import { hasPremium } from "./access";
import { answeredSince, dueDays } from "./cards";
import { course, getLesson } from "./content";
import type { DayLesson } from "./day";
import { focusSkill, modulesFor, type FocusSkill } from "./focus";
import { lastModule, mayLeaveOut } from "./left-out";
import { mockRows } from "./mocks";
import { courseOverview, focusLater, focusModule, type LessonRow, type LessonStanding } from "./overview";
import { today, type Plan } from "./plan";
import { getProgress, type Progress } from "./progress";
import type { Result } from "./result";
import { daysBetween, dueBy, nearDays, type DueDay } from "./review";
import { countsOf } from "./weak-spots";
import { getMistakes } from "./weak-spots-store";
import { siteDay } from "@/lib/site-time";

const DAY_MS = 24 * 60 * 60 * 1000;
/** As many as fit in the longest day: an hour of checkpoints. */
const LESSONS = 4;
/** In the last days before the exam, the plan goes to the last module, which prepares the exam itself. */
const LAST_DAYS = 14;
/** One whole practice exam a fortnight is still in time, so from then on the next one is offered wherever the learner is in the course. */
const DAYS_PER_MOCK = 14;

/** What depends on the learner's own day: how long until the exam is, and so what comes first. */
export type PlanOfDay = Plan & {
  /** The next open lessons, the one to go on with first. */
  lessons: DayLesson[];
  /** The first whole practice exam that is open and has papers left: after a module that is done, or because the exam is near. */
  mock: { id: string; title: string; done: number; total: number } | null;
};

/** Everything the daily page needs. The page's browser picks the learner's own day out of `plans`. */
export type TodayData = Settings & {
  userId: string;
  /** The server's day, for a browser that can't say its own. */
  serverDay: string;
  /** By day, for each day that it can be for the learner now. */
  plans: Record<string, PlanOfDay>;
  dueDays: DueDay[];
  /** Lessons finished in the last two days. */
  finished: { title: string; minutes: number; doneAt: string; /** A checkpoint that wasn't passed. */ failed?: Result }[];
  /** Lessons with writing or speaking tasks that were skipped. */
  skipped: { id: string; title: string; count: number }[];
  /** The skill that the initial test found weakest, while its modules aren't all done. `next`: the plan goes to the first of them now. */
  focus: { skill: FocusSkill; modules: { number: number; title: string; locked: boolean }[]; next: boolean; /** Module 1 isn't done yet. */ later: boolean } | null;
  /** Mistakes of the mock exams that can be practised today. */
  weakSpots: number;
  /** When each phrase was answered, for those of the last days. */
  answered: string[];
  /** Modules with lessons to do that the learner may leave out of the plan, and whether they do. */
  modulesLeft: LeftModule[];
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
  const [progress, premium, settings, days, latest, saved, answered] = await Promise.all([
    getProgress(userId), hasPremium(userId, now), getSettings(userId), dueDays(userId), latestCheck(userId, now),
    getLeftOut(userId), answeredSince(userId, new Date(now.getTime() - 2 * DAY_MS)),
  ]);
  const weakSpots = premium ? countsOf(await getMistakes(userId), siteDay(now)).ready : 0;
  // The last module may be new since they were saved.
  const leftOut = mayLeaveOut(saved);
  const finishedCheck = latest?.finishedAt ? latest : latest && (await latestFinishedCheck(userId));
  const { modules } = courseOverview(course.modules, progress, premium);
  const skill = focusSkill(finishedCheck);
  const focused = skill && focusModule(modules, skill);
  const target = focused && leftOut.includes(focused) ? null : focused;
  const rows = modules.flatMap((module) =>
    module.lessons.map((lesson) => ({ ...lesson, moduleTitle: module.title, locked: module.locked })),
  );
  const open = new Set(rows.filter(({ locked }) => !locked).map(({ id }) => id));
  const doneIds = new Set(rows.filter(({ state }) => state === "done").map(({ id }) => id));

  const isOut = ({ moduleId, state }: { moduleId: string; state: LessonStanding }) => leftOut.includes(moduleId) && state !== "begun";
  const todo = rows.filter(({ id, locked }) => !locked && !doneIds.has(id));
  /** Once everything else is done, what was left out comes back. */
  const leaving = todo.some((row) => !isOut(row));
  const near = nearDays(now);
  /** Whether the exam is on this day or at most so many days after it. */
  const within = (day: string, most: number) => {
    const left = settings.testDate === null ? -1 : daysBetween(day, settings.testDate);
    return left >= 0 && left <= most;
  };

  /** What was begun, then in the last days the last module, then the module that the initial test points at, and what was left out at the very end. */
  const rank = ({ state, moduleId }: { state: LessonStanding; moduleId: string }, examNear: boolean) => {
    if (state === "begun") return 0;
    if (examNear && state === "new" && moduleId === lastModule) return 1;
    if (state === "new" && moduleId === target) return 2;
    return leftOut.includes(moduleId) ? 4 : 3;
  };
  // As on the course page: what was begun, then what is new, then checkpoints to pass.
  const lessonsOn = (day: string) => {
    const examNear = within(day, LAST_DAYS);
    return (["begun", "new", "failed"] as const)
      .flatMap((wanted) => rows.filter((row) => row.state === wanted && !row.locked && !(leaving && isOut(row))).map((row) => ({ ...row, state: wanted })))
      // The sort keeps the order of the rest.
      .sort((one, two) => rank(one, examNear) - rank(two, examNear))
      .slice(0, LESSONS)
      .map((row): DayLesson => {
        const { id, kind, title, goal, moduleTitle, state } = row;
        return { id, kind, title, goal, moduleTitle, state, minutes: minutesLeft(row, progress.get(id), state) };
      });
  };
  const finished = rows.flatMap(({ id, title, moduleTitle, kind, minutes, state, result }) => {
    const doneAt = progress.get(id)?.doneAt;
    if (!doneAt || Date.parse(doneAt) < now.getTime() - 2 * DAY_MS) return [];
    return [{ title: kind === "checkpoint" ? `Checkpoint: ${moduleTitle}` : title, minutes: minutes!, doneAt, ...(state === "failed" && { failed: result! }) }];
  });
  const passed = new Set(modules.filter(({ done, lessons, locked }) => !locked && lessons.length > 0 && done === lessons.length).map(({ id }) => id));
  const mocksLeft = premium ? mockRows(course.mocks, progress).filter(({ done, papers }) => done < papers.length) : [];
  const mockOn = (day: string) => {
    const mock = mocksLeft.find(({ after }) => passed.has(after)) ?? (within(day, DAYS_PER_MOCK * mocksLeft.length) ? mocksLeft[0] : undefined);
    return mock ? { id: mock.id, title: mock.title, done: mock.done, total: mock.papers.length } : null;
  };
  const mockMinutes = mocksLeft.flatMap(({ papers }) => papers).reduce((sum, { done, minutes }) => sum + (done ? 0 : minutes), 0);
  const taught = skill ? modulesFor(modules, skill) : [];

  const planFor = (day: string): PlanOfDay => ({
    lessons: lessonsOn(day),
    mock: mockOn(day),
    ...today({
      mockMinutes,
      lessons: rows.filter((row) => !(leaving && isOut(row)) || row.locked || doneIds.has(row.id)).map((row) => ({ id: row.id, minutes: minutesLeft(row, progress.get(row.id), row.state) })),
      done: doneIds, open: (id) => open.has(id), dueCards: dueBy(days, day), now: day, ...settings,
    }),
  });
  const modulesLeft = modules.flatMap(({ id, title, lessons, locked }, i): LeftModule[] => {
    const left = lessons.filter((lesson) => todo.some((row) => row.id === lesson.id) && lesson.state !== "begun");
    if (locked || id === lastModule || !left.length) return [];
    const minutes = left.reduce((sum, row) => sum + minutesLeft(row, progress.get(row.id), row.state), 0);
    return [{ id, number: i + 1, title, lessons: left.length, minutes, out: leaving && leftOut.includes(id) }];
  });
  return {
    ...settings,
    userId,
    answered,
    weakSpots,
    modulesLeft,
    serverDay: near[1],
    plans: Object.fromEntries(near.map((day) => [day, planFor(day)])),
    dueDays: days,
    finished,
    skipped: rows.filter(({ skipped, locked }) => skipped > 0 && !locked).map(({ id, title, skipped }) => ({ id, title, count: skipped })),
    focus: skill && taught.some(({ done, lessons }) => done < lessons.length)
      ? { skill, modules: taught.map(({ number, title, locked }) => ({ number, title, locked })), next: target !== null, later: focusLater(modules, skill) }
      : null,
    test: finishedCheck ? null : latest ? "begun" : "new",
    testFirst: !finishedCheck && progress.size === 0,
    shown: shownOf(progress),
  };
}
