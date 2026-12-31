import { expect, test } from "vitest";
import { betterResult, neededToPass, passed, rightFirstTime } from "./result";

test("a checkpoint is passed at 70% right first time, and not a question below", () => {
  expect([passed({ firstRight: 7, marked: 10 }), passed({ firstRight: 6, marked: 10 })]).toEqual([true, false]);
  expect([passed({ firstRight: 9, marked: 12 }), passed({ firstRight: 8, marked: 12 })]).toEqual([true, false]);
  for (const marked of [10, 11, 12]) {
    expect(passed({ firstRight: neededToPass(marked), marked })).toBe(true);
    expect(passed({ firstRight: neededToPass(marked) - 1, marked })).toBe(false);
  }
});

test("only a first try that was right counts", () => {
  const answers = { a: { right: true, tries: 1 }, b: { right: true, tries: 2 }, c: { right: false, tries: 1 } };
  expect(rightFirstTime(["a", "b", "c", "d"], answers)).toEqual({ firstRight: 1, marked: 4 });
});

test("the better of two results has the higher share", () => {
  const [low, high] = [{ firstRight: 7, marked: 12 }, { firstRight: 6, marked: 10 }];
  expect(betterResult(low, high)).toBe(high);
  expect(betterResult(high, low)).toBe(high);
  expect(betterResult(null, low)).toBe(low);
});
