import { REVIEW_SESSION } from "./limits";
import { USUAL_DAILY_MINUTES } from "./plan";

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
  /** For the review and the lessons together. The initial test says its own time. */
  minutes: number;
  /** The learner has done the day's lessons, and others are left for tomorrow. */
  enough: boolean;
  /** Then: the next lesson, for who wants more. */
  more: DayLesson | null;
};

/** About twenty seconds a phrase. */
export const reviewMinutes = (cards: number) => Math.ceil(cards / 3);

/**
 * One learner's day: the phrases that are due first, then as many lessons as their minutes hold, and at least one.
 * `lessons` are the open ones still to do, in order; `minutesDone` what the lessons finished today took.
 */
export function planDay({ due, testFirst, lessons, dailyMinutes, minutesDone }: {
  due: number;
  /** A new learner, who hasn't taken the initial test. */
  testFirst: boolean;
  lessons: DayLesson[];
  dailyMinutes: number | null;
  minutesDone: number;
}): Day {
  const items: DayItem[] = [];
  let minutes = 0;
  let left = (dailyMinutes ?? USUAL_DAILY_MINUTES) - minutesDone;
  const spend = (cost: number) => {
    minutes += cost;
    left -= cost;
  };
  if (due > 0) {
    const count = Math.min(due, REVIEW_SESSION);
    items.push({ kind: "review", count, minutes: reviewMinutes(count) });
    spend(reviewMinutes(count));
  }
  if (testFirst) items.push({ kind: "test" });

  const [first, ...later] = lessons;
  const enough = !!first && minutesDone > 0 && left < first.minutes / 2;
  if (enough || !first) return { items, minutes, enough, more: first ?? null };
  const add = (lesson: DayLesson) => {
    items.push({ kind: "lesson", lesson });
    spend(lesson.minutes);
  };
  add(first);
  if (!testFirst) {
    for (const lesson of later) {
      if (lesson.minutes > left) break;
      add(lesson);
    }
  }
  return { items, minutes, enough, more: null };
}
