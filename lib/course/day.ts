import { reviewGoal, USUAL_DAILY_MINUTES } from "./plan";

/** A lesson or checkpoint that is still to do. */
export type DayLesson = {
  id: string;
  kind: "lesson" | "checkpoint";
  title: string;
  goal: string;
  moduleTitle: string;
  state: "new" | "begun" | "failed";
  /** What is left of it. */
  minutes: number;
};
export type DayItem = { kind: "test" } | { kind: "review"; count: number; minutes: number } | { kind: "lesson"; lesson: DayLesson };
export type Day = {
  /** What to do, in order. */
  items: DayItem[];
  /** For the review and the lessons together. Of a lesson that takes several days, today's share. The initial test says its own time. */
  minutes: number;
  /** The learner has done the day's lessons, and others are left for tomorrow. */
  enough: boolean;
  /** Then: the next lesson, for who wants more. */
  more: DayLesson | null;
  /** The day's phrases are done, and this many more are waiting. */
  waiting: number;
};

/** About half a minute a phrase: most are whole sentences to type. */
export const reviewMinutes = (cards: number) => Math.ceil(cards / 2);

/** How many days a lesson takes at the learner's minutes a day. A few minutes over are no second day. */
export const daysFor = (minutes: number, dailyMinutes: number | null) => {
  const daily = dailyMinutes ?? USUAL_DAILY_MINUTES;
  return minutes <= daily * 1.25 ? 1 : Math.ceil(minutes / daily);
};
/** Less than this of a long lesson isn't worth beginning. */
const LEAST_SHARE = 10;

/**
 * One learner's day: the phrases that are due first, up to the day's number, then as many lessons as their minutes hold, and at least one.
 * `lessons` are the open ones still to do, in order; `minutesDone` what the lessons finished today took.
 */
export function planDay({ due, testFirst, lessons, dailyMinutes, minutesDone, reviewed = 0 }: {
  due: number;
  /** A new learner, who hasn't taken the initial test. */
  testFirst: boolean;
  lessons: DayLesson[];
  dailyMinutes: number | null;
  minutesDone: number;
  /** Phrases answered today. */
  reviewed?: number;
}): Day {
  const items: DayItem[] = [];
  let minutes = 0;
  let left = (dailyMinutes ?? USUAL_DAILY_MINUTES) - minutesDone;
  const spend = (cost: number) => {
    minutes += cost;
    left -= cost;
  };
  const goal = reviewGoal(dailyMinutes);
  const count = Math.min(due, Math.max(0, goal - reviewed));
  const waiting = count > 0 ? 0 : due;
  if (count > 0) {
    items.push({ kind: "review", count, minutes: reviewMinutes(count) });
    spend(reviewMinutes(count));
  }
  if (testFirst) items.push({ kind: "test" });

  const [first, ...later] = lessons;
  const enough = !!first && minutesDone > 0 && left < Math.min(first.minutes, dailyMinutes ?? USUAL_DAILY_MINUTES) / 2;
  if (enough || !first) return { items, minutes, enough, more: first ?? null, waiting };
  const add = (lesson: DayLesson) => {
    items.push({ kind: "lesson", lesson });
    spend(daysFor(lesson.minutes, dailyMinutes) > 1 ? Math.min(lesson.minutes, Math.max(left, LEAST_SHARE)) : lesson.minutes);
  };
  add(first);
  if (!testFirst) {
    for (const lesson of later) {
      if (lesson.minutes > left) break;
      add(lesson);
    }
  }
  return { items, minutes, enough, more: null, waiting };
}
