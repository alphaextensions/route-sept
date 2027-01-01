import { REVIEW_DAY, REVIEW_SESSION } from "./limits";
import { daysBetween } from "./review";

/** Until the learner says how many minutes a day they have. */
export const USUAL_DAILY_MINUTES = 30;

/** How many phrases a day are enough, however many wait: one go at least, and never more than half of the learner's minutes above that. */
export const reviewGoal = (dailyMinutes: number | null): number =>
  Math.min(REVIEW_DAY, Math.max(REVIEW_SESSION, dailyMinutes ?? USUAL_DAILY_MINUTES));

/** On the shortest day. */
const LEAST_REVIEW_MINUTES = 5;
/** What the phrases of one lesson cost: about ten of them, four times before the exam, half a minute each. */
const REVIEW_PER_LESSON = 20;
export type Work = { lessonsLeft: number; lessonMinutes: number; mockMinutes: number; days: number; dailyMinutes: number | null };
/** Minutes a day to finish it all: the lessons, the mock exams, and the review that the lessons bring. */
export function minutesPerDay({ lessonsLeft, lessonMinutes, mockMinutes, days, dailyMinutes }: Work): number {
  if (!lessonsLeft && !mockMinutes) return 0;
  const review = Math.min(reviewGoal(dailyMinutes) / 2, Math.max(LEAST_REVIEW_MINUTES, (lessonsLeft * REVIEW_PER_LESSON) / days));
  return (lessonMinutes + mockMinutes) / days + review;
}
/** Up to the next five minutes, as the page says it. */
export const roundMinutes = (minutes: number) => Math.ceil(minutes / 5) * 5;

export type Plan = {
  /** The first lesson not done yet that the learner can open. */
  next: string | null;
  reviews: number;
  /**
   * `none`: no exam date, or only locked lessons are left. `past`: the exam was before today.
   * `ahead`: at most half of the learner's daily minutes are needed. `tight`: more than all of them.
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
  /** The lessons, the mock exams and a daily review, for each day until the exam. Null like `perWeek`. */
  minutesADay: number | null;
  /** What `lessonsLeft` take, and the papers of the mock exams that are still to do. */
  lessonMinutes: number;
  mockMinutes: number;
};

/**
 * What to do today. `now` is today and `testDate` the exam, both as YYYY-MM-DD in the learner's calendar.
 * `lessons` holds written ones only, in order: the others would count as locked. `minutes`: what is left of each.
 * `mockMinutes`: the papers still to do of the mock exams in the plan (see mocks.ts), 0 when the learner can’t open them.
 */
export function today({ lessons, done, open, dueCards, testDate, dailyMinutes, mockMinutes = 0, now }: {
  lessons: { id: string; minutes: number }[];
  done: Set<string>;
  open: (id: string) => boolean;
  dueCards: number;
  testDate: string | null;
  dailyMinutes: number | null;
  mockMinutes?: number;
  now: string;
}): Plan {
  const undone = lessons.filter(({ id }) => !done.has(id));
  const left = undone.filter(({ id }) => open(id));
  const lockedLeft = undone.length - left.length;
  const plan = { next: left[0]?.id ?? null, reviews: dueCards, lessonsLeft: left.length, lockedLeft, lessonMinutes: left.reduce((sum, { minutes }) => sum + minutes, 0), mockMinutes };
  if (testDate === null) return { ...plan, pace: "none", daysLeft: null, perWeek: null, minutesADay: null };
  const daysLeft = daysBetween(now, testDate);
  if (daysLeft < 0) return { ...plan, pace: "past", daysLeft: null, perWeek: null, minutesADay: null };
  if (!left.length && lockedLeft) return { ...plan, pace: "none", daysLeft, perWeek: null, minutesADay: null };

  const days = Math.max(daysLeft, 1);
  const minutesADay = minutesPerDay({ ...plan, days, dailyMinutes });
  const own = dailyMinutes ?? USUAL_DAILY_MINUTES;
  const pace = roundMinutes(minutesADay) > own ? "tight" : minutesADay <= own / 2 ? "ahead" : "on-track";
  return { ...plan, pace, daysLeft, perWeek: Math.ceil((left.length * 7) / days), minutesADay };
}
