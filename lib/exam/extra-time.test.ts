import { expect, test } from "vitest";
import { extraOf, withExtra } from "./extra-time";

test("extra time is added in per cent, in whole seconds", () => {
  expect([null, 25, 50].map((extra) => withExtra(324, extra as never))).toEqual([324, 405, 486]);
  expect(withExtra(45, 25)).toBe(56);
});

test("what a test had on top is read from its own times", () => {
  for (const seconds of [324, 552, 648]) {
    for (const extra of [null, 25, 50] as const) expect(extraOf(seconds, withExtra(seconds, extra))).toBe(extra);
  }
  expect(extraOf(324, 700)).toBeNull();
});
