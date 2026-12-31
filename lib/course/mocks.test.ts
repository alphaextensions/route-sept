import { expect, test } from "vitest";
import type { Mock } from "./content";
import { byThird, mockRows, paperStanding } from "./mocks";
import type { Progress } from "./progress";

const mock: Mock = {
  id: "x01", title: "Mock exam 1", after: "m08",
  papers: [["listening", 35], ["reading", 60], ["writing", 60], ["speaking", 12]].map(([skill, minutes]) => ({ id: `x01-${skill}`, skill, minutes })) as Mock["papers"],
};
const done = (changes: Partial<Progress>): Progress => ({
  run: 1, step: 39, answers: {}, runFirstRight: 20, runMarked: 39, firstRight: 24, marked: 39, doneAt: "2026-03-01T00:00:00Z", ...changes,
});
const task = (right: boolean) => ({ right, tries: 1 });

test("each paper says how it went, by its best sitting, and writing and speaking never get a mark", () => {
  const unmarked = { runFirstRight: 0, runMarked: 0, firstRight: 0, marked: 0 };
  const [row] = mockRows([mock], new Map([
    ["x01-listening", done({})],
    ["x01-reading", { ...done({}), doneAt: null, runMarked: null, marked: null, firstRight: null }],
    ["x01-writing", done({ ...unmarked, answers: { w1: task(true), w2: task(false), w3: task(true) } })],
    ["x01-speaking", done({ ...unmarked, runMarked: null, answers: {} })],
  ]));
  expect(row.done).toBe(3);
  expect(row.papers.map(paperStanding)).toEqual(["Done: 24 of 39 right", "60 minutes", "Done: 2 of 3 tasks", "Done"]);
  expect(mockRows([mock], new Map())[0].papers.map(paperStanding)).toEqual(["35 minutes", "60 minutes", "60 minutes", "About 12 minutes"]);
});

test("the result is split into the easier, the middle and the harder third", () => {
  const steps = Array.from({ length: 39 }, (_, i) => ({ id: `q${i + 1}` }));
  const answers = { q1: task(true), q13: task(true), q14: task(true), q27: task(false), q39: task(true) };
  expect(byThird(steps, answers).map(({ first, last, right, total }) => [first, last, right, total])).toEqual([[1, 13, 2, 13], [14, 26, 1, 13], [27, 39, 1, 13]]);
});

test("a paper that was started again keeps its best result, but its page is a start page", () => {
  const [{ papers: [paper] }] = mockRows([mock], new Map([["x01-listening", done({ run: 2, runMarked: null, runFirstRight: null, answers: {} })]]));
  expect(paper).toMatchObject({ done: true, hasResult: false });
  expect(paperStanding(paper)).toBe("Done: 24 of 39 right");
  expect(mockRows([mock], new Map([["x01-listening", done({})]]))[0].papers[0].hasResult).toBe(true);
});
