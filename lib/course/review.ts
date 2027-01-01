/** Spaced review. Days are calendar days of the learner, written YYYY-MM-DD, so they have no time zone. */

/** How long a card waits at each stage. A new card is at stage 0. */
export const REVIEW_DAYS = [1, 3, 7, 16, 35];
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Where a card goes after an answer, and in how many days it comes back. */
export function nextStage(stage: number, remembered: boolean): { stage: number; days: number } {
  const next = remembered ? Math.min(stage + 1, REVIEW_DAYS.length - 1) : 0;
  return { stage: next, days: REVIEW_DAYS[next] };
}

export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * MS_PER_DAY).toISOString().slice(0, 10);

/** Negative when `to` is before `from`. */
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / MS_PER_DAY;

/** Yesterday, today and tomorrow by the server's clock (UTC). The learner's day is one of them, wherever they are. */
export function nearDays(now = new Date()): [string, string, string] {
  const day = now.toISOString().slice(0, 10);
  return [addDays(day, -1), day, addDays(day, 1)];
}

/** How many phrases come back on a day. */
export type DueDay = { due: string; count: number };

/** How many are due on `day` or before. */
export const dueBy = (days: DueDay[], day: string) => days.reduce((sum, { due, count }) => (due <= day ? sum + count : sum), 0);
/** The first day after `day` with phrases. `days` in order. */
export const dueAfter = (days: DueDay[], day: string): DueDay | null => days.find(({ due }) => due > day) ?? null;

export const phrases = (count: number) => (count === 1 ? "1 phrase" : `${count} phrases`);

/** "The next 4 phrases come back in 3 days". */
export const nextBack = ({ due, count }: DueDay, today: string) =>
  `The next ${count === 1 ? "phrase comes" : `${phrases(count)} come`} back ${whenDue(due, today)}`;

/** "tomorrow", "in 3 days". */
export function whenDue(due: string, today: string): string {
  const days = daysBetween(today, due);
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}
