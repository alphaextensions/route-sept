/** Spaced review. Days are calendar days of the learner, written YYYY-MM-DD, so they have no time zone. */

/** How long a card waits at each stage. A new card is at stage 0. */
const DAYS = [1, 3, 7, 16, 35];
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Where a card goes after an answer, and in how many days it comes back. */
export function nextStage(stage: number, remembered: boolean): { stage: number; days: number } {
  const next = remembered ? Math.min(stage + 1, DAYS.length - 1) : 0;
  return { stage: next, days: DAYS[next] };
}

export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * MS_PER_DAY).toISOString().slice(0, 10);

/** Negative when `to` is before `from`. */
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / MS_PER_DAY;
