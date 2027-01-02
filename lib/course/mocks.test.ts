import { expect, test } from "vitest";
import type { Mock, Module } from "./content";
import { byThird, minutesOfMocks, mockRows, mockToOffer, paperStanding, plannedMocks, skillModules } from "./mocks";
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

test("a best result with recordings read as text says so", () => {
  const standing = (changes: Partial<Progress>) => paperStanding(mockRows([mock], new Map([["x01-listening", done(changes)]]))[0].papers[0]);
  expect(standing({ runFirstRight: 24, asText: ["q1", "q2"] })).toBe("Done: 24 of 39 right, practice with text");
  expect(standing({ runFirstRight: 24, asText: [] })).toBe("Done: 24 of 39 right");
  // An earlier sitting was better.
  expect(standing({ asText: ["q1"] })).toBe("Done: 24 of 39 right");
});

test("each third points to a module of its skill, by the place in the course, and to none once most of it is right", () => {
  const modules = [["m01", "exam"], ["m05", "reading"], ["m03", "listening"], ["m07", "reading"], ["m02", "reading"]].map(([id, skill]) => ({ id, skill, title: `T ${id}` })) as Module[];
  const reading = skillModules(modules, "reading");
  expect(reading.map(({ id, number }) => [id, number])).toEqual([["m05", 2], ["m07", 4], ["m02", 5]]);
  const steps = Array.from({ length: 39 }, (_, i) => ({ id: `q${i + 1}` }));
  const right = (count: number) => Object.fromEntries(steps.slice(0, count).map(({ id }) => [id, task(true)]));
  expect(byThird(steps, right(9), reading).map(({ next }) => next?.id)).toEqual(["m05", "m07", "m02"]);
  expect(byThird(steps, right(10), reading).map(({ next }) => next?.id)).toEqual([undefined, "m07", "m02"]);
  // With fewer modules than thirds, the hardest one serves for the rest.
  expect(byThird(steps, {}, reading.slice(0, 2)).map(({ next }) => next?.id)).toEqual(["m05", "m07", "m07"]);
  expect(byThird(steps, {}).map(({ next }) => next)).toEqual([null, null, null]);
  // And none of them says that most was right.
  expect(byThird(steps, right(10)).map(({ most }) => most)).toEqual([true, false, false]);
});

const afters = ["m08", "m11", "m14", "m16", "m18", "m12", "m12", "m12"];
/** Eight mock exams in the order of the course; `finished` by their place from 1, and the listening of `begun` is done. */
const eight = (finished: number[] = [], begun?: number) =>
  afters.map((after, i) => {
    const papers = mockRows([mock], new Map())[0].papers.map((paper, j) => ({ ...paper, done: finished.includes(i + 1) || (begun === i + 1 && j === 0) }));
    return { id: `n${i + 1}`, title: `Mock exam ${i + 1}`, after, papers, done: papers.filter(({ done }) => done).length };
  });
const planned = (...of: Parameters<typeof eight>) => plannedMocks(eight(...of)).map(({ id }) => id);

test("the plan counts three mock exams in all, whichever were taken, and the others are extra", () => {
  expect(planned()).toEqual(["n1", "n2", "n3"]);
  expect(planned([1])).toEqual(["n2", "n3"]);
  expect(planned([1, 5])).toEqual(["n2"]);
  expect(planned([1, 2, 3])).toEqual([]);
  expect(planned([4, 5, 6, 7])).toEqual([]);
  // What was begun is finished first, wherever it stands in the course.
  expect(planned([2], 4)).toEqual(["n4", "n1"]);
  expect(planned([1, 2], 7)).toEqual(["n7"]);
  expect(minutesOfMocks(plannedMocks(eight([2], 4)))).toBe(2 * 167 - 35);
  expect(minutesOfMocks(plannedMocks(eight()))).toBe(3 * 167);
  expect(minutesOfMocks(plannedMocks(eight([1], 2)))).toBe(2 * 167 - 35);
  // With fewer in the course, it counts those.
  expect(plannedMocks(eight().slice(0, 1))).toHaveLength(1);
});

test("the day offers a mock exam of the plan after its module, or from a fortnight for each before the exam, and never an extra one", () => {
  const offer = (finished: number[], passed: string[], daysLeft: number | null) => mockToOffer(plannedMocks(eight(finished)), new Set(passed), daysLeft)?.id ?? null;
  expect([null, -1, 43, 105].map((days) => offer([], [], days))).toEqual([null, null, null, null]);
  expect([0, 42].map((days) => offer([], [], days))).toEqual(["n1", "n1"]);
  expect([14, 15].map((days) => offer([1, 2], [], days))).toEqual(["n3", null]);
  expect(offer([], ["m11"], null)).toBe("n2");
  // The other papers of one that was begun wait for no module and no date.
  expect(mockToOffer(plannedMocks(eight([2], 4)), new Set(["m08"]), null)?.id).toBe("n4");
  for (const days of [null, 0, 10]) expect(offer([1, 2, 3], afters, days)).toBeNull();
});
