import { content } from "@/lib/content";
import { withText, type LevelRange } from "./level-range-text";
import { nclcFor } from "./score";
import type { Level } from "./types";

/** The levels of each third of a paper, as content/course/GUIDE.md has them written. */
const LEVELS: [Level, Level][] = [["A2", "B1"], ["B1", "B2"], ["B2", "C1"]];
/** What one right answer is worth in each third: as in our full tests, halfway between its two levels. */
const WORTH = LEVELS.map(([one, two]) => (content.points[one] + content.points[two]) / 2);
/** Of all the points that an exam paper has. */
const MOST = 699;
/** Our papers end at C1 and the exam goes on to C2, so the same share of right answers is worth a little less there. */
const MARGIN = 0.95;

/**
 * A rough level from a whole listening or reading paper of a mock exam. `answers`: for each question in the order of the paper whether the
 * answer was right, or null without one, which counts as wrong, as in the exam.
 *
 * Nobody has measured these questions, so the level that the points would give is the top of the range and the one below it the bottom.
 * At the ends the range is open.
 *
 * `asText`: how many recordings of a listening paper were read as text. With even one there is no level.
 */
export function levelRange(skill: "listening" | "reading", answers: (boolean | null)[], asText = 0): LevelRange {
  const questions = answers.length;
  const assisted = skill === "listening" && withText(asText, questions);
  if (assisted) return assisted;
  const answered = answers.filter((right) => right !== null).length;
  if (!answered || answered * 2 < questions) return { kind: "too-few", answered, questions };
  const size = Math.ceil(questions / 3);
  const worth = (i: number) => WORTH[Math.floor(i / size)];
  const earned = answers.reduce((sum, right, i) => sum + (right ? worth(i) : 0), 0);
  const all = answers.reduce((sum, _, i) => sum + worth(i), 0);
  const reached = nclcFor(skill === "listening" ? "L" : "R", Math.floor((earned / all) * MOST * MARGIN));
  if (reached >= 10) return { kind: "range", low: 9, high: null };
  return { kind: "range", low: reached > 4 ? reached - 1 : null, high: reached };
}
