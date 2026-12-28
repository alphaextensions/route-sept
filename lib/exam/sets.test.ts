import { expect, test } from "vitest";
import { content } from "@/lib/content";
import { durationSeconds, itemIds } from "./sets";

test.each([["L", "listening"], ["R", "reading"]] as const)("a full %s set is every item in file order", (paper, key) => {
  expect(itemIds(paper, "full")).toEqual(content[key].map((q) => q.id));
  expect(itemIds(paper, "full")).toHaveLength(39);
});

test.each([["L", "l"], ["R", "r"]] as const)("a short %s set is ids 1 to 12", (paper, prefix) => {
  expect(itemIds(paper, "short")).toEqual(Array.from({ length: 12 }, (_, i) => `${prefix}${i + 1}`));
});

test("durations", () => {
  expect(durationSeconds("L", "full")).toBe(2100);
  expect(durationSeconds("R", "full")).toBe(3600);
  expect(durationSeconds("L", "short")).toBe(648);
  expect(durationSeconds("R", "short")).toBe(1104);
});
