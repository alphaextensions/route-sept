import { content } from "@/lib/content";
import type { Level, Marked, Skill } from "./types";

const minimumKey = { L: "listening", R: "reading", W: "writing", S: "speaking" } as const;

/** 3 means below NCLC 4. */
export function nclcFor(skill: Skill, score: number): number {
  const { levels } = content.nclcMinimum;
  return content.nclcMinimum[minimumKey[skill]].reduce((nclc, minimum, i) => (score >= minimum ? levels[i] : nclc), 3);
}

/** Estimated score out of 699 for a full test. */
export function pointsFor(marked: Marked[]): number {
  return marked.reduce((sum, { level, correct }) => sum + (correct ? content.points[level] : 0), 0);
}

const weight: Record<Level, number> = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };
// [fewest weighted points, NCLC]. The lowest band sits above what guessing would earn.
const shortBands = [[38, 10], [33, 9], [28, 8], [22, 7], [17, 6], [13, 5], [11, 4]] as const;

/** Rough NCLC from the 12 questions of a short test. */
export function estimateShort(marked: Marked[]): number {
  const total = marked.reduce((sum, { level, correct }) => sum + (correct ? weight[level] : 0), 0);
  return shortBands.find(([minimum]) => total >= minimum)?.[1] ?? 3;
}
