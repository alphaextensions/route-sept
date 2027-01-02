import { rangeText } from "./level-range-text";

/** What was done in one test. `asText`: how many recordings the learner read instead of hearing them. */
export type Evidence = { answered: number; total: number; asText: number };
export type Score = Evidence & { correct: number };

/** The score of a stored attempt. Of a running one it would tell how many are right so far. */
export function scoreOf(attempt: {
  item_ids: string[];
  read_as_text: string[];
  responses: { choice: number | null; correct: boolean }[];
}): Score {
  return {
    correct: attempt.responses.filter(({ correct }) => correct).length,
    answered: attempt.responses.filter(({ choice }) => choice !== null).length,
    total: attempt.item_ids.length,
    asText: attempt.read_as_text.length,
  };
}

/**
 * Why an initial or short test says nothing about the level, or null when it does. The one rule for both tests, wherever a level,
 * or advice that follows from it, would show: at least half of the questions answered, as in the mock exams, and every recording heard.
 */
export function noLevel({ answered, total, asText }: Evidence): { label: string; reasons: string[] } | null {
  const tooFew = !answered || answered * 2 < total;
  if (!tooFew && !asText) return null;
  return {
    label: asText ? "Practice with text" : "Too few answers for a level",
    reasons: [
      ...(asText ? [`${asText} of the ${total} recordings didn’t play, so you got ${asText === 1 ? "its" : "their"} text instead. Answers from a text can’t show a listening level, so this result gives none.`] : []),
      ...(tooFew ? [rangeText({ kind: "too-few", answered, questions: total })] : []),
    ],
  };
}
