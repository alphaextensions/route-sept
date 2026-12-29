import { expect, test } from "vitest";
import { byBand, firstGap } from "./gaps";

const levels = ["A1", "A2", "A2", "B1", "B1", "B1", "B2", "B2", "B2", "B2", "C1", "C1"] as const;
/** r: right, w: wrong, -: blank */
const result = (outcomes: string) =>
  byBand(levels.map((level, i) => ({ level, right: 0, chosen: outcomes[i] === "r" ? 0 : outcomes[i] === "w" ? 1 : null })));

test("counts each kind of listening and keeps the question numbers that were missed", () => {
  expect(result("rrwr-rwrrwrw").map(({ right, total, missed }) => [right, total, missed])).toEqual([
    [2, 3, [3]],
    [2, 3, [5]],
    [2, 4, [7, 10]],
    [1, 2, [12]],
  ]);
});

test("a kind that wasn't asked is left out", () => {
  expect(byBand([{ level: "B1", right: 0, chosen: 0 }]).map(({ range }) => range)).toEqual(["B1"]);
});

test.each([
  ["the easiest kind with more than a third missed", "rrwr-rwrrwrw", "B2"],
  ["the easiest one when everything is missed", "------------", "A1 to A2"],
  ["the easiest single miss when no kind is weak", "rrrrwrrwrrrr", "B1"],
  ["the hardest kind when only that is missed", "rrrrrrrrrrww", "C1 to C2"],
])("works on %s", (_, outcomes, range) => {
  expect(firstGap(result(outcomes))?.range).toBe(range);
});

test("nothing to work on when everything is right", () => {
  expect(firstGap(result("rrrrrrrrrrrr"))).toBeUndefined();
});
