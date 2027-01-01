import { existsSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { content, getInterview, getItem, getOpinion, getWritingTask } from "./content";

const counts = { A1: 4, A2: 6, B1: 9, B2: 10, C1: 6, C2: 4 };

function countByLevel(questions: { level: string }[]) {
  const totals: Record<string, number> = {};
  for (const { level } of questions) totals[level] = (totals[level] ?? 0) + 1;
  return totals;
}

test.each(["listening", "reading"] as const)("%s has a full 39-question spread", (paper) => {
  expect(content[paper]).toHaveLength(39);
  expect(countByLevel(content[paper])).toEqual(counts);
});

test("ids are unique", () => {
  const ids = [...content.listening, ...content.reading].map((q) => q.id);
  expect(new Set(ids).size).toBe(78);
});

test("every recording exists", () => {
  for (const q of content.listening) expect(existsSync(`public/${q.audio}`), q.audio).toBe(true);
});

describe("getItem", () => {
  test("finds a question by paper and id", () => {
    expect(getItem("L", "l1")).toBe(content.listening.find((q) => q.id === "l1"));
    expect(getItem("R", "r1")).toBe(content.reading.find((q) => q.id === "r1"));
  });

  test("returns undefined for an unknown id or the wrong paper", () => {
    expect(getItem("L", "nope")).toBeUndefined();
    expect(getItem("R", "l1")).toBeUndefined();
  });
});

test("the tasks of writing and speaking are found by id", () => {
  expect(getWritingTask("A1")).toBe(content.writing[0].tasks[0]);
  expect(getInterview("i3")).toMatchObject({ id: "i3", audio: "audio/i3.mp3" });
  expect(getOpinion("t1")).toMatchObject({ id: "t1", audio: "audio/t1.mp3" });
  expect([getWritingTask("A"), getInterview("t1"), getOpinion("i3")]).toEqual([undefined, undefined, undefined]);
});
