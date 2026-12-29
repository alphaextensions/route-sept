import { expect, test } from "vitest";
import { getItem } from "@/lib/content";
import { itemIds } from "@/lib/exam/sets";
import { SAMPLE_ID } from "./sample";

test("the landing page gives away no answer of the short test", () => {
  expect(getItem("L", SAMPLE_ID)).toBeDefined();
  expect(itemIds("L", "short")).not.toContain(SAMPLE_ID);
});
