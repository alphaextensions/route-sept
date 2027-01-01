import { expect, test } from "vitest";
import { SAMPLE_ID } from "@/components/landing/sample";
import { content, getItem } from "@/lib/content";
import { durationSeconds, itemIds } from "./sets";

test.each([["L", "listening"], ["R", "reading"]] as const)("a full %s set is every item in file order", (paper, key) => {
  expect(itemIds(paper, "full")).toEqual(content[key].map((q) => q.id));
  expect(itemIds(paper, "full")).toHaveLength(39);
});

test.each([["L", "l"], ["R", "r"]] as const)("a short %s set is ids 1 to 12", (paper, prefix) => {
  expect(itemIds(paper, "short")).toEqual(Array.from({ length: 12 }, (_, i) => `${prefix}${i + 1}`));
});

test("the level sets", () => {
  expect(itemIds("L", "level")).toEqual(["l16", "l21", "l22", "l26", "l27", "l32"]);
  expect(itemIds("R", "level")).toEqual(["r16", "r20", "r21", "r26", "r27", "r32"]);
  expect([durationSeconds("L", "level"), durationSeconds("R", "level")]).toEqual([324, 552]);
});

test.each(["L", "R"] as const)("%s: one A2, two B1, two B2, one C1, none in the short test", (paper) => {
  const ids = itemIds(paper, "level");
  expect(ids.map((id) => getItem(paper, id)!.level)).toEqual(["A2", "B1", "B1", "B2", "B2", "C1"]);
  expect(ids.filter((id) => itemIds(paper, "short").includes(id))).toEqual([]);
});

test("the landing page's sample is in no set but the full one", () => {
  expect(itemIds("L", "short")).not.toContain(SAMPLE_ID);
  expect(itemIds("L", "level")).not.toContain(SAMPLE_ID);
  expect(itemIds("L", "full")).toContain(SAMPLE_ID);
});

test("durations", () => {
  expect(durationSeconds("L", "full")).toBe(2100);
  expect(durationSeconds("R", "full")).toBe(3600);
  expect(durationSeconds("L", "short")).toBe(648);
  expect(durationSeconds("R", "short")).toBe(1104);
});
