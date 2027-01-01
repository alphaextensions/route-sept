/** How much longer a learner can have every timed part, in per cent. The database takes no others. */
export const EXTRA_TIMES = [25, 50] as const;
/** Null: the exam's own time. */
export type ExtraTime = (typeof EXTRA_TIMES)[number] | null;

export const withExtra = (seconds: number, extra: ExtraTime) => Math.round(seconds * (1 + (extra ?? 0) / 100));

/** What was given on top, worked out from the time that a test had. */
export const extraOf = (seconds: number, given: number): ExtraTime =>
  EXTRA_TIMES.find((extra) => Math.abs(given - withExtra(seconds, extra)) < 2) ?? null;
