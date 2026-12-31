import { expect, test } from "vitest";
import { focusSkill, modulesFor, modulesText } from "./focus";

const check = (listening: number | null, reading: number | null) => ({ listening: { attemptId: "l", right: listening }, reading: { attemptId: "r", right: reading } });

test("the lower of listening and reading is the skill to work on; level ones, or no finished test, name none", () => {
  expect(focusSkill(check(2, 5))).toBe("listening");
  expect(focusSkill(check(5, 2))).toBe("reading");
  expect(focusSkill(check(0, 1))).toBe("listening");
  expect([check(3, 3), check(4, null), check(null, null), null].map(focusSkill)).toEqual([null, null, null, null]);
});

test("a skill's modules carry their numbers in the course", () => {
  const modules = (["exam", "listening", "reading", "listening"] as const).map((skill, i) => ({ id: `m0${i}`, title: "", skill, free: false }));
  expect(modulesFor(modules, "listening").map(({ number }) => number)).toEqual([2, 4]);
  expect([[3], [3, 10], [3, 10, 15]].map(modulesText)).toEqual(["module 3", "modules 3 and 10", "modules 3, 10 and 15"]);
});
