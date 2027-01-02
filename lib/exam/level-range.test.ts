import { expect, test } from "vitest";
import { levelRange } from "./level-range";
import { ESTIMATE, rangeText } from "./level-range-text";

/** So many right in each third of 13; the others wrong, or without an answer. */
const paper = (right: number[], rest: false | null = false) => right.flatMap((count) => Array.from({ length: 13 }, (_, i) => (i < count ? true : rest)));
const textOf = (right: number[], skill: "listening" | "reading" = "listening") => rangeText(levelRange(skill, paper(right)));

test.each([
  ["nothing right", [0, 0, 0], "Below NCLC 4"],
  ["what guessing gives", [4, 4, 3], "Below NCLC 4"],
  ["just under the first level", [13, 10, 0], "Below NCLC 4"],
  ["the first level", [13, 11, 0], "About NCLC 4 or below"],
  ["both easier thirds and nothing else", [13, 13, 0], "About NCLC 4 to 5"],
  ["a little of the harder third", [13, 13, 3], "About NCLC 5 to 6"],
  ["enough of it for NCLC 7", [13, 13, 4], "About NCLC 6 to 7"],
  ["more of it", [13, 13, 6], "About NCLC 7 to 8"],
  ["ten in each third", [10, 10, 10], "About NCLC 7 to 8"],
  ["much of it", [13, 13, 7], "About NCLC 8 to 9"],
  ["nearly all", [13, 13, 8], "About NCLC 9 or above"],
  ["all right", [13, 13, 13], "About NCLC 9 or above"],
])("%s", (_, right, text) => expect(textOf(right)).toBe(text));

test("each paper has its own scale", () => {
  expect(textOf([13, 11, 0], "reading")).toBe("Below NCLC 4");
  expect(textOf([13, 13, 0], "reading")).toBe("About NCLC 4 or below");
  expect(textOf([13, 13, 4], "reading")).toBe("About NCLC 6 to 7");
});

test("harder questions count for more", () => {
  // 24 right both times.
  expect(textOf([12, 9, 3])).toBe("About NCLC 4 or below");
  expect(textOf([3, 9, 12])).toBe("About NCLC 6 to 7");
});

test("one more right answer never lowers the range, and the range is always two levels or open at an end", () => {
  for (const skill of ["listening", "reading"] as const) {
    let before = 0;
    for (let count = 0; count <= 39; count++) {
      const range = levelRange(skill, Array.from({ length: 39 }, (_, i) => i < count));
      if (range.kind !== "range") throw new Error("No range");
      const top = range.high ?? 10;
      expect(top).toBeGreaterThanOrEqual(before);
      if (range.low !== null && range.high !== null) expect(range.high - range.low).toBe(1);
      before = top;
    }
  }
});

test("a paper with less than half of its answers gives no range", () => {
  const first = (count: number) => Array.from({ length: 39 }, (_, i) => (i < count ? true : null));
  expect(levelRange("reading", first(19))).toEqual({ kind: "too-few", answered: 19, questions: 39 });
  expect(rangeText(levelRange("reading", first(19)))).toMatch(/^You answered 19 of 39 questions\. That is too few/);
  expect(rangeText(levelRange("reading", first(19)))).not.toMatch(/NCLC/);
  expect(levelRange("reading", first(20))).toMatchObject({ kind: "range" });
  expect(levelRange("reading", [])).toMatchObject({ kind: "too-few" });
});

test("no answer counts as a wrong one", () => {
  expect(levelRange("listening", paper([13, 13, 3], null))).toEqual(levelRange("listening", paper([13, 13, 3])));
});

test("a listening paper with a recording read as text gives no level, however good the answers are", () => {
  const all = paper([13, 13, 13]);
  expect(levelRange("listening", all, 0)).toEqual({ kind: "range", low: 9, high: null });
  expect(levelRange("listening", all, 1)).toEqual({ kind: "with-text", read: 1, questions: 39 });
  expect(levelRange("listening", all, 39)).toEqual({ kind: "with-text", read: 39, questions: 39 });
  // Also when there are too few answers for a level anyway.
  expect(levelRange("listening", paper([1, 0, 0], null), 2)).toMatchObject({ kind: "with-text", read: 2 });
  for (const read of [1, 39]) {
    const text = rangeText(levelRange("listening", all, read));
    expect(text).toContain(`you read ${read} of 39 recordings as text`);
    expect(text).not.toMatch(/NCLC|point|score/i);
  }
  // A reading paper is read anyway.
  expect(levelRange("reading", all, 5)).toMatchObject({ kind: "range" });
});

test("the words never give points", () => {
  for (let harder = 0; harder <= 13; harder++) expect(textOf([13, 13, harder], "reading")).not.toMatch(/699|point|score/i);
  expect(ESTIMATE).toBe("An estimate, not an official result.");
});
