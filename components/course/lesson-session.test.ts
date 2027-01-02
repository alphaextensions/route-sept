import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "@/components/test-runner/api";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { memoryStorage } from "@/components/test-runner/test-storage";
import type { Answers, Progress, StepInput } from "@/lib/course/progress";
import { createLessonSession, mergeAnswers } from "./lesson-session";

const FIRST = { right: true, tries: 1 };
const WRONG = { right: false, tries: 1 };
const none = { runFirstRight: null, runMarked: null, firstRight: null, marked: null, doneAt: null };
const progress = (changes: Partial<Progress> = {}): Progress => ({ run: 1, step: 0, answers: {}, ...none, ...changes });
const markedIds = ["c1", "c2"];

/** Does what the database does, for one learner and one lesson. */
function server(row: Progress = progress()) {
  let down: ApiError | null = null;
  const calls: StepInput[] = [];
  return {
    calls,
    row: () => row,
    fail: (reason: ConstructorParameters<typeof ApiError>[0] | null) => (down = reason && new ApiError(reason)),
    async save(input: StepInput): Promise<Progress> {
      calls.push(input);
      if (down) throw down;
      if (input.run < row.run) return row;
      const answers = mergeAnswers(row.answers, input.answers);
      const right = markedIds.filter((id) => answers[id]?.right && answers[id].tries === 1).length;
      const result =
        input.done || row.runMarked !== null
          ? { runFirstRight: right, runMarked: 2, firstRight: Math.max(right, row.firstRight ?? 0), marked: 2, doneAt: "x" }
          : {};
      row = { ...row, step: Math.max(row.step, input.step), answers, ...(input.asText && { asText: input.asText }), ...result };
      return row;
    },
    async restart(run: number): Promise<Progress> {
      if (down) throw down;
      if (run === row.run) row = { ...row, run: run + 1, step: 0, answers: {}, asText: undefined, runFirstRight: null, runMarked: null };
      return row;
    },
  };
}
const steps = 4;
function open(api = server(), saved: Progress | null = null, device = memoryStorage()) {
  const session = createLessonSession({ lessonId: "m01-l1", steps, markedIds, taskIds: ["w1"], saved, storage: learnerStorage("a", () => device), api });
  session.start();
  sessions.push(session);
  return { session, api, device };
}
const sessions: { stop(): void }[] = [];
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
});
afterEach(() => {
  sessions.splice(0).forEach((session) => session.stop());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("the better of two answers is kept, whichever comes first", () => {
  const cases: [Answers[string], Answers[string]][] = [
    [FIRST, WRONG],
    [FIRST, { right: true, tries: 2 }],
    [{ right: false, tries: 3 }, WRONG],
    [{ right: true, tries: 9 }, { right: false, tries: 1 }],
  ];
  for (const [better, other] of cases) {
    expect(mergeAnswers({ c1: better }, { c1: other })).toEqual({ c1: better });
    expect(mergeAnswers({ c1: other }, { c1: better })).toEqual({ c1: better });
  }
});

test("opening a lesson sends nothing", async () => {
  const { session, api } = open();
  await settle();
  expect(session.getState()).toMatchObject({ position: 0, unsaved: false, notice: null });
  expect(api.calls).toEqual([]);
});

test("each answer and each step is saved, and the first try is what counts", async () => {
  const { session, api } = open();
  session.answer("c1", false);
  session.answer("c1", true);
  session.answer("c2", true);
  session.next();
  expect(session.getState().unsaved).toBe(true);
  await settle();
  expect(session.getState().unsaved).toBe(false);
  expect(api.row()).toMatchObject({ step: 1, answers: { c1: { right: true, tries: 2 }, c2: FIRST } });
  // Practising a step again changes nothing.
  session.answer("c2", false);
  await settle();
  expect(api.row().answers.c2).toEqual(FIRST);
});

test("going back doesn't lose the furthest step", async () => {
  const { session, api } = open();
  session.next();
  session.next();
  session.goTo(0);
  await settle();
  expect(session.getState().position).toBe(0);
  expect(api.row().step).toBe(2);
});

test("from a step ahead of the run, going on leads back to where the learner was, and counts nothing", async () => {
  const { session, api } = open();
  session.next();
  await settle();
  session.goTo(3);
  session.next();
  await settle();
  expect(session.getState()).toMatchObject({ position: 1, step: 1, done: false, unsaved: false });
  expect(api.calls).toHaveLength(1);
  session.next();
  expect(session.getState()).toMatchObject({ position: 2, step: 2 });
});

test("passing the last step ends the run with its result, also without a connection", async () => {
  const { session, api, device } = open();
  api.fail("unreachable");
  session.answer("c1", true);
  session.answer("c2", false);
  for (let i = 0; i < steps; i++) session.next();
  await settle();
  expect(session.getState()).toMatchObject({
    position: steps, done: true, notice: "unreachable", unsaved: true, result: { firstRight: 1, marked: 2 }, best: { firstRight: 1, marked: 2 },
  });
  // The page is loaded again, still offline.
  session.stop();
  const again = open(api, null, device);
  await settle();
  expect(again.session.getState()).toMatchObject({ position: steps, done: true, unsaved: true });
  api.fail(null);
  window.dispatchEvent(new Event("online"));
  await settle();
  expect(again.session.getState()).toMatchObject({ unsaved: false, notice: null });
  expect(api.row()).toMatchObject({ step: steps, runFirstRight: 1, runMarked: 2 });
});

test("it opens at the furthest step known here or on the server, with the answers of both", async () => {
  const device = memoryStorage();
  const first = open(server(), null, device);
  first.api.fail("unreachable");
  first.session.answer("c1", true);
  first.session.next();
  await settle();
  first.session.stop();
  const saved = progress({ step: 2, answers: { c2: WRONG } });
  const { session, api } = open(server(saved), saved, device);
  expect(session.getState()).toMatchObject({ position: 2, answers: { c1: FIRST, c2: WRONG } });
  await settle();
  expect(api.row()).toMatchObject({ step: 2, answers: { c1: FIRST, c2: WRONG } });
});

test("a step beyond a lesson that got shorter opens its last step, unless the lesson was done", () => {
  const long = progress({ step: 9 });
  expect(open(server(long), long).session.getState()).toMatchObject({ position: steps - 1, done: false });
  const done = progress({ step: 9, runFirstRight: 1, runMarked: 2, firstRight: 1, marked: 2, doneAt: "x" });
  expect(open(server(done), done).session.getState()).toMatchObject({ position: steps, done: true });
  // And one that got longer after it was done stays done.
  const short = { ...done, step: 2 };
  expect(open(server(short), short).session.getState()).toMatchObject({ position: steps, done: true });
});

test("a run begun on another device replaces the older one here", async () => {
  const api = server(progress({ run: 2, step: 1, answers: { c2: WRONG }, firstRight: 2, marked: 2, doneAt: "x" }));
  const { session } = open(api, progress({ step: 3 }));
  session.answer("c1", true);
  await settle();
  expect(session.getState()).toMatchObject({
    run: 2, position: 1, answers: { c2: WRONG }, startedElsewhere: true, unsaved: false, best: { firstRight: 2, marked: 2 },
  });
  expect(api.row().answers).toEqual({ c2: WRONG });
});

test("taking it again sends what is unsent first, then starts from the top and keeps the best result", async () => {
  const { session, api } = open();
  session.answer("c1", true);
  session.answer("c2", true);
  for (let i = 0; i < steps; i++) session.next();
  await session.restart();
  expect(session.getState()).toMatchObject({
    run: 2, position: 0, answers: {}, done: false, best: { firstRight: 2, marked: 2 }, startedElsewhere: false, restartNotice: null,
  });
  expect(api.row()).toMatchObject({ run: 2, firstRight: 2 });
  // The device remembers the new run too.
  session.answer("c1", false);
  for (let i = 0; i < steps; i++) session.next();
  await settle();
  expect(session.getState()).toMatchObject({ result: { firstRight: 0, marked: 2 }, best: { firstRight: 2 } });
});

test("taking it again without a connection says so and keeps the finished run", async () => {
  const { session, api } = open();
  for (let i = 0; i < steps; i++) session.next();
  await settle();
  api.fail("unreachable");
  await session.restart();
  expect(session.getState()).toMatchObject({ run: 1, done: true, restartNotice: "unreachable", restarting: false });
});

test("a refused save stops, and other failures try again by themselves", async () => {
  const { session, api } = open();
  api.fail("missing");
  session.next();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(api.calls).toHaveLength(1);
  expect(session.getState().notice).toBe("missing");
  api.fail("server");
  session.next();
  await vi.advanceTimersByTimeAsync(4_000);
  expect(api.calls.length).toBeGreaterThan(2);
  api.fail(null);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(session.getState()).toMatchObject({ notice: null, unsaved: false });
});

test("two tabs add to each other", async () => {
  const api = server();
  const device = memoryStorage();
  const one = open(api, null, device).session;
  const two = open(api, null, device).session;
  one.answer("c1", true);
  two.answer("c2", false);
  one.refresh();
  expect(one.getState().answers).toEqual({ c1: FIRST, c2: WRONG });
  await settle();
  expect(api.row().answers).toEqual({ c1: FIRST, c2: WRONG });
});

test("answers to steps that the lesson no longer marks are left behind", async () => {
  const saved = progress({ answers: { old: FIRST } });
  const { session, api } = open(server(saved), saved);
  session.next();
  await settle();
  expect(api.calls).toHaveLength(1);
  expect(api.calls[0].answers).toEqual({});
});

test("a second tab is done waiting once the first one has saved", async () => {
  const api = server();
  const device = memoryStorage();
  const one = open(api, null, device).session;
  const two = open(api, null, device).session;
  one.next();
  two.refresh(); // The browser tells the other tabs about each change in its storage.
  expect(two.getState().unsaved).toBe(true);
  await settle();
  two.refresh();
  await settle();
  expect(two.getState()).toMatchObject({ step: 1, unsaved: false });
});

test("a second tab sends what the first one couldn't, when that one is gone", async () => {
  const api = server();
  const device = memoryStorage();
  const one = open(api, null, device).session;
  const two = open(api, null, device).session;
  one.next();
  one.stop();
  two.refresh();
  await settle();
  expect(two.getState().unsaved).toBe(false);
  expect(api.row().step).toBe(1);
});

test("the one slip with accents that a step allows is remembered for this run, and never sent", async () => {
  const { session, api, device } = open();
  expect(session.getState().slips).toEqual([]);
  session.slip("c1");
  await settle();
  expect(api.calls).toEqual([]);
  expect(session.getState()).toMatchObject({ slips: ["c1"], answers: {}, unsaved: false });
  session.stop();
  // After a reload, and in another tab.
  const again = open(api, null, device).session;
  expect(again.getState().slips).toEqual(["c1"]);
  const tab = open(api, null, device).session;
  again.slip("c2");
  tab.refresh();
  expect(tab.getState().slips).toEqual(["c1", "c2"]);
  again.answer("c1", true);
  await settle();
  expect(Object.keys(api.calls[0]).sort()).toEqual(["answers", "done", "run", "step"]);
  expect(api.row().answers.c1).toEqual(FIRST);
  for (let i = 0; i < steps; i++) again.next();
  await again.restart();
  expect(again.getState()).toMatchObject({ run: 2, slips: [] });
});

test("a task that was skipped is remembered, and doing it later puts that right; it never counts toward the result", async () => {
  const { session, api } = open();
  session.task("w1", false);
  await settle();
  expect(api.row().answers).toEqual({ w1: WRONG });
  session.task("w1", false);
  expect(session.getState().answers.w1).toEqual(WRONG);
  session.task("w1", true);
  session.task("w1", false);
  await settle();
  expect(api.row().answers).toEqual({ w1: { right: true, tries: 2 } });
  expect(session.getState().result).toEqual({ firstRight: 0, marked: 2 });
});

test("a paper of a mock exam ends with all its answers at once", async () => {
  const { session, api } = open();
  session.finish({ c1: FIRST, c2: WRONG, gone: FIRST });
  expect(session.getState()).toMatchObject({ position: steps, done: true, result: { firstRight: 1, marked: 2 } });
  await settle();
  expect(api.calls).toEqual([{ run: 1, step: steps, answers: { c1: FIRST, c2: WRONG }, done: true }]);
  expect(session.getState().unsaved).toBe(false);
});

test("a paper that was finished on another device first keeps that result, also when this device was offline", async () => {
  const theirs: Progress = {
    run: 1, step: steps, answers: { c1: FIRST }, runFirstRight: 1, runMarked: 2, firstRight: 1, marked: 2, doneAt: "x",
  };
  const paper = (saved: Progress | null, device = memoryStorage(), save = async () => theirs) => {
    const session = createLessonSession({
      lessonId: "x01-reading", steps, markedIds, saved, storage: learnerStorage("a", () => device), api: { ...server(), save }, oneSitting: true,
    });
    session.start();
    sessions.push(session);
    return { session, device };
  };
  const { session } = paper(null);
  session.finish({ c1: WRONG, c2: FIRST });
  await settle();
  expect(session.getState()).toMatchObject({ answers: { c1: FIRST }, result: { firstRight: 1, marked: 2 }, unsaved: false });
  // The same after a reload, when the answers never got through.
  const offline = paper(null, memoryStorage(), async () => Promise.reject(new ApiError("unreachable")));
  offline.session.finish({ c1: WRONG, c2: FIRST });
  await settle();
  offline.session.stop();
  const again = paper(theirs, offline.device).session;
  expect(again.getState()).toMatchObject({ answers: { c1: FIRST }, unsaved: false, done: true });
  expect(again.getState().answers).not.toHaveProperty("c2");
});

test("a paper ends with the recordings that were read as text, and keeps them until the server has them", async () => {
  const api = server();
  const paper = (saved: Progress | null, device = memoryStorage()) => {
    const session = createLessonSession({ lessonId: "x01-listening", steps, markedIds, saved, storage: learnerStorage("a", () => device), api, oneSitting: true });
    session.start();
    sessions.push(session);
    return { session, device };
  };
  const { session, device } = paper(null);
  expect(session.getState().asText).toEqual([]);
  api.fail("unreachable");
  session.finish({ c1: FIRST }, ["c2", "gone"]);
  await settle();
  expect(session.getState()).toMatchObject({ asText: ["c2"], unsaved: true });
  session.stop();
  api.fail(null);
  const again = paper(null, device).session;
  await settle();
  expect(api.calls.at(-1)).toEqual({ run: 1, step: steps, answers: { c1: FIRST }, done: true, asText: ["c2"] });
  expect(again.getState()).toMatchObject({ asText: ["c2"], unsaved: false });
  // Another device has only what the server says.
  expect(paper(api.row()).session.getState().asText).toEqual(["c2"]);
  // A paper saved before this was noted counts as heard.
  expect(paper(progress({ step: steps, answers: { c1: FIRST }, runFirstRight: 1, runMarked: 2, firstRight: 1, marked: 2, doneAt: "x" })).session.getState().asText).toEqual([]);
  await again.restart();
  expect(again.getState()).toMatchObject({ run: 2, asText: [] });
});
