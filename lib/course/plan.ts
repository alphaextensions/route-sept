import { daysBetween } from "./review";

/** Needing more lessons a week than this is tight, whatever time the learner has. */
const TIGHT_PER_WEEK = 5;
export const MINUTES_PER_LESSON = 30;
/** Until the learner says how many minutes a day they have. */
export const USUAL_DAILY_MINUTES = 30;

export type Plan = {
  /** The first lesson not done yet that the learner can open. */
  next: string | null;
  reviews: number;
  /**
   * `none`: no exam date, or only locked lessons are left. `past`: the exam was before today.
   * `ahead`: at most half of the learner's daily minutes are needed.
   */
  pace: "none" | "ahead" | "on-track" | "tight" | "past";
  /** Lessons not done yet that the learner can open. */
  lessonsLeft: number;
  /** Lessons not done yet that the learner can't open. The pace leaves them out, so say how many there are. */
  lockedLeft: number;
  /** 0 on the day of the exam. Null without an exam date to come. */
  daysLeft: number | null;
  /**
   * Lessons a week to finish by the exam, rounded up. Null when `pace` is `none` or `past`.
   * In the last week this can be more than the lessons left.
   */
  perWeek: number | null;
};

/**
 * What to do today. `now` is today and `testDate` the exam, both as YYYY-MM-DD in the learner's calendar.
 * `lessonOrder` holds written lessons only: the others would count as locked.
 */
export function today({ lessonOrder, done, open, dueCards, testDate, dailyMinutes, now }: {
  lessonOrder: string[];
  done: Set<string>;
  open: (id: string) => boolean;
  dueCards: number;
  testDate: string | null;
  dailyMinutes: number | null;
  now: string;
}): Plan {
  const undone = lessonOrder.filter((id) => !done.has(id));
  const left = undone.filter(open);
  const lockedLeft = undone.length - left.length;
  const plan = { next: left[0] ?? null, reviews: dueCards, lessonsLeft: left.length, lockedLeft };
  if (testDate === null) return { ...plan, pace: "none", daysLeft: null, perWeek: null };
  const daysLeft = daysBetween(now, testDate);
  if (daysLeft < 0) return { ...plan, pace: "past", daysLeft: null, perWeek: null };
  if (!left.length && lockedLeft) return { ...plan, pace: "none", daysLeft, perWeek: null };

  const needed = (left.length * 7) / Math.max(daysLeft, 1);
  const possible = ((dailyMinutes ?? USUAL_DAILY_MINUTES) * 7) / MINUTES_PER_LESSON;
  const pace = needed > TIGHT_PER_WEEK ? "tight" : needed <= possible / 2 ? "ahead" : "on-track";
  return { ...plan, pace, daysLeft, perWeek: Math.ceil(needed) };
}
