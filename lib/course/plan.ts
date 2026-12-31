import { daysBetween } from "./review";

/** Needing more minutes of lessons a week than this is tight, whatever time the learner has: five of half an hour. */
const TIGHT_PER_WEEK = 150;
/** A day, beside the lessons: about ten phrases. */
export const REVIEW_MINUTES = 5;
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
  /** The lessons and a daily review, for each day until the exam. Null like `perWeek`. */
  minutesADay: number | null;
};

/**
 * What to do today. `now` is today and `testDate` the exam, both as YYYY-MM-DD in the learner's calendar.
 * `lessons` holds written ones only, in order: the others would count as locked. `minutes`: what is left of each.
 */
export function today({ lessons, done, open, dueCards, testDate, dailyMinutes, now }: {
  lessons: { id: string; minutes: number }[];
  done: Set<string>;
  open: (id: string) => boolean;
  dueCards: number;
  testDate: string | null;
  dailyMinutes: number | null;
  now: string;
}): Plan {
  const undone = lessons.filter(({ id }) => !done.has(id));
  const left = undone.filter(({ id }) => open(id));
  const lockedLeft = undone.length - left.length;
  const plan = { next: left[0]?.id ?? null, reviews: dueCards, lessonsLeft: left.length, lockedLeft };
  if (testDate === null) return { ...plan, pace: "none", daysLeft: null, perWeek: null, minutesADay: null };
  const daysLeft = daysBetween(now, testDate);
  if (daysLeft < 0) return { ...plan, pace: "past", daysLeft: null, perWeek: null, minutesADay: null };
  if (!left.length && lockedLeft) return { ...plan, pace: "none", daysLeft, perWeek: null, minutesADay: null };

  const days = Math.max(daysLeft, 1);
  const daily = left.reduce((sum, { minutes }) => sum + minutes, 0) / days;
  const minutesADay = daily && daily + REVIEW_MINUTES;
  const pace = daily * 7 > TIGHT_PER_WEEK ? "tight" : minutesADay <= (dailyMinutes ?? USUAL_DAILY_MINUTES) / 2 ? "ahead" : "on-track";
  return { ...plan, pace, daysLeft, perWeek: Math.ceil((left.length * 7) / days), minutesADay };
}
