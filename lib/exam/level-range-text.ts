/** What a listening or reading paper says about the level, in words that the browser may have. */

/** `low` null: below NCLC 4, where the exam's scale for it begins. `high` null: NCLC 9 and everything above it. */
export type LevelRange = { kind: "range"; low: number | null; high: number | null } | { kind: "too-few"; answered: number; questions: number };

export const ESTIMATE = "An estimate, not an official result.";
export const WHY_RANGE =
  "It is a range because 39 questions can’t say more, and because the weight of each question is our own: the official scale isn’t published. When in doubt, we put it lower.";

/** "About NCLC 6 to 7". Never one level alone. */
export function rangeText(range: LevelRange): string {
  if (range.kind === "too-few") {
    return `You answered ${range.answered} of ${range.questions} questions. That is too few to estimate a level: answer at least half of them next time.`;
  }
  const { low, high } = range;
  if (high === null) return "About NCLC 9 or above";
  if (low === null) return high < 4 ? "Below NCLC 4" : `About NCLC ${high} or below`;
  return `About NCLC ${low} to ${high}`;
}
