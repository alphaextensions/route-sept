import { describe, expect, test } from "vitest";
import { getItem } from "@/lib/content";
import { estimateShort, nclcFor, pointsFor } from "./score";
import { itemIds } from "./sets";
import type { Level, Marked, Paper, SetKind } from "./types";

const levels: Level[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

function mark(paper: Paper, kind: SetKind, isCorrect: (level: Level) => boolean): Marked[] {
  return itemIds(paper, kind).map((id) => {
    const { level } = getItem(paper, id)!;
    return { level, correct: isCorrect(level) };
  });
}
const allCorrect = (paper: Paper, kind: SetKind) => mark(paper, kind, () => true);
const allWrong = (paper: Paper, kind: SetKind) => mark(paper, kind, () => false);
const correctUpTo = (paper: Paper, top: Level) =>
  mark(paper, "full", (level) => levels.indexOf(level) <= levels.indexOf(top));

describe("nclcFor", () => {
  test.each([
    ["L", 330, 3], ["L", 331, 4], ["L", 457, 6], ["L", 458, 7], ["L", 549, 10],
    ["R", 452, 6], ["R", 453, 7], ["W", 9, 6], ["W", 10, 7], ["S", 16, 10],
  ] as const)("%s %i is NCLC %i", (skill, score, nclc) => expect(nclcFor(skill, score)).toBe(nclc));
});

describe("pointsFor", () => {
  test("a perfect full test is 699", () => expect(pointsFor(allCorrect("L", "full"))).toBe(699));
  test("everything up to B2 is 411", () => expect(pointsFor(correctUpTo("R", "B2"))).toBe(411));
  test("nothing right is 0", () => expect(pointsFor(allWrong("R", "full"))).toBe(0));
});

describe("estimateShort", () => {
  test("a perfect short test is NCLC 10, an empty one 3", () => {
    expect(estimateShort(allCorrect("L", "short"))).toBe(10);
    expect(estimateShort(allWrong("L", "short"))).toBe(3);
  });

  // One correct answer of the n-th level is worth n.
  const worth = (total: number): Marked[] => [
    ...Array<Marked>(Math.floor(total / 6)).fill({ level: "C2", correct: true }),
    ...(total % 6 ? [{ level: levels[(total % 6) - 1], correct: true }] : []),
    { level: "C2", correct: false },
  ];

  test.each([
    [10, 3], [11, 4], [12, 4], [13, 5], [16, 5], [17, 6], [21, 6], [22, 7],
    [27, 7], [28, 8], [32, 8], [33, 9], [37, 9], [38, 10],
  ])("%i weighted points is NCLC %i", (total, nclc) => expect(estimateShort(worth(total))).toBe(nclc));
});
