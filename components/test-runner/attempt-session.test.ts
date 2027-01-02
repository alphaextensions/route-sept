import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AttemptResult, AttemptView } from "@/lib/attempts/types";
import { ApiError, type AttemptApi } from "./api";
import { createAttemptSession, forgetAttempt, holdsAttempt } from "./attempt-session";
import type { KeyValue } from "./learner-storage";
import { memoryStorage } from "./test-storage";

const START = Date.parse("2026-03-01T10:00:00.000Z");
const DEADLINE = START + 648_000;
const ids = Array.from({ length: 12 }, (_, i) => `l${i + 1}`);

function view(overrides: Partial<AttemptView> = {}): AttemptView {
  return {
    status: "running",
    id: "t1",
    paper: "L",
    setKind: "short",
    deadlineAt: new Date(DEADLINE).toISOString(),
    serverNow: new Date(START).toISOString(),
    currentIndex: 0,
    questions: ids.map((id) => ({ id, audio: `/audio/${id}.mp3`, text: null, question: "?", options: ["a", "b", "c", "d"], heard: false, position: null, rev: 0 })),
    ...overrides,
  };
}
const withFirst = (first: Partial<AttemptView["questions"][number]>) =>
  view({ questions: view().questions.map((question, i) => (i ? question : { ...question, ...first })) });

/** The reading part of the four-skill test. */
const readingView = () =>
  view({
    paper: "R",
    setKind: "level",
    questions: ["r16", "r20", "r21"].map((id) => ({ id, audio: "", text: "Bonjour", question: "?", options: ["a", "b", "c", "d"], heard: false, position: null, rev: 0 })),
  });

const api = {
  save: vi.fn<AttemptApi["save"]>(),
  heard: vi.fn<AttemptApi["heard"]>(),
  finish: vi.fn<AttemptApi["finish"]>(),
};
let storage: KeyValue;
let clock: number;
const sessions: { stop: () => void }[] = [];

/** A page load. The clock here is the server's; the page works that out from its own. */
function open(from = view()) {
  const session = createAttemptSession({ view: from, storage, api, now: () => clock });
  session.start();
  sessions.push(session);
  return session;
}
const settle = () => vi.advanceTimersByTimeAsync(0);
const unreachable = () => new ApiError("unreachable");

beforeEach(() => {
  vi.useFakeTimers();
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", page);
  storage = memoryStorage();
  storage.setItem("attempt", "t1");
  clock = START + 5_000;
  api.save.mockReset().mockResolvedValue(undefined);
  api.heard.mockReset().mockImplementation(async (_id, _itemId, failed) => (failed ? "Bonjour" : undefined));
  api.finish.mockReset().mockResolvedValue({ status: "finished" } as AttemptResult);
});
afterEach(() => {
  sessions.splice(0).forEach((session) => session.stop());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("an answer is stamped with server time, saved with the place, and stays selected", async () => {
  const session = open();
  session.recordingStarted();
  session.recordingEnded();
  session.answer(2);
  await settle();
  expect(api.save).toHaveBeenCalledWith("t1", [{ itemId: "l1", position: 2, answeredAt: "2026-03-01T10:00:05.000Z", rev: 1 }], 0);
  expect(session.getState().answers.l1).toBe(2);
  session.next();
  await settle();
  expect(api.save).toHaveBeenLastCalledWith("t1", [], 1);
  expect(session.getState().index).toBe(1);
});

test("the rev continues from the server's or the one on this device, whichever is larger", async () => {
  const first = open(withFirst({ heard: true, position: 1, rev: 7 }));
  first.answer(1); // no change
  first.answer(3);
  await settle();
  expect(api.save.mock.calls.map(([, answers]) => answers)).toEqual([[expect.objectContaining({ position: 3, rev: 8 })]]);
  // A reload where the server answered from before that save.
  const second = open(withFirst({ heard: true, position: 1, rev: 7 }));
  expect(second.getState().answers.l1).toBe(3);
  second.answer(0);
  await settle();
  expect(api.save.mock.lastCall![1]).toEqual([expect.objectContaining({ position: 0, rev: 9 })]);
});

test("answers made without a connection wait on the device and are sent when it returns", async () => {
  api.save.mockRejectedValue(unreachable());
  const session = open();
  session.recordingStarted();
  session.recordingEnded();
  session.answer(2);
  session.next();
  await settle();
  expect(session.getState().notice).toBe("unreachable");

  // The page is reloaded, and the server knows nothing of all this.
  session.stop();
  const again = open();
  expect(again.getState()).toMatchObject({ index: 1, answers: { l1: 2 } });
  await settle();
  api.save.mockResolvedValue(undefined);
  window.dispatchEvent(new Event("online"));
  await settle();
  expect(api.save).toHaveBeenLastCalledWith("t1", [expect.objectContaining({ itemId: "l1", position: 2 })], 1);
  expect(again.getState().notice).toBeNull();
});

test("a recording counts as played after a reload, even when the server never heard of it", async () => {
  api.heard.mockRejectedValue(unreachable());
  const session = open();
  session.recordingStarted();
  await settle();
  session.stop();
  api.heard.mockResolvedValue(undefined);
  const again = open();
  expect(again.getState().heard.l1).toBe("played");
  await settle();
  expect(api.heard).toHaveBeenLastCalledWith("t1", "l1", false);
});

test("a failed recording brings its transcript, later if need be, and again after a reload", async () => {
  api.heard.mockRejectedValueOnce(unreachable()).mockResolvedValue("Bonjour");
  const session = open();
  session.recordingFailed();
  await settle();
  expect(session.getState()).toMatchObject({ heard: { l1: "failed" }, transcripts: {} });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(session.getState().transcripts).toEqual({ l1: "Bonjour" });
  session.stop();
  const again = open(withFirst({ heard: true }));
  await settle();
  expect(again.getState()).toMatchObject({ heard: { l1: "failed" }, transcripts: { l1: "Bonjour" } });
});

test("finishing names the recordings that failed, also when the server never got their reports", async () => {
  api.heard.mockRejectedValue(unreachable());
  const session = open();
  session.recordingFailed();
  session.next();
  session.recordingStarted();
  session.recordingEnded();
  session.finish("done");
  await settle();
  expect(api.finish).toHaveBeenCalledWith("t1", [], ["l1"]);
});

test("a recording that breaks off while its start is being reported still gets its transcript", async () => {
  let arrive = () => {};
  api.heard.mockImplementationOnce(() => new Promise((resolve) => (arrive = () => resolve(undefined)))).mockResolvedValue("Bonjour");
  const session = open();
  session.recordingStarted();
  await settle();
  session.recordingFailed();
  arrive();
  await settle();
  expect(session.getState()).toMatchObject({ heard: { l1: "failed" }, transcripts: { l1: "Bonjour" } });
});

test("no answer and no moving on before the recording has ended", async () => {
  const session = open();
  const tryBoth = () => {
    session.answer(1);
    session.next();
    return session.getState();
  };
  session.recordingEnded();
  expect(tryBoth()).toMatchObject({ index: 0, answers: { l1: null }, heard: {} });
  session.recordingStarted();
  expect(tryBoth()).toMatchObject({ index: 0, answers: { l1: null }, heard: { l1: "playing" } });
  session.recordingEnded();
  expect(tryBoth()).toMatchObject({ index: 1, answers: { l1: 1 }, heard: { l1: "played" } });
});

test("a reading question can be answered at once, and nothing is sent as heard", async () => {
  const session = open(readingView());
  session.answer(2);
  await settle();
  expect(api.save).toHaveBeenCalledWith("t1", [expect.objectContaining({ itemId: "r16", position: 2 })], 0);
  session.next();
  session.next(); // left blank
  session.answer(1);
  session.next();
  await settle();
  expect(session.getState()).toMatchObject({ answers: { r16: 2, r20: null, r21: 1 }, finishing: "done", finished: true });
  expect(api.heard).not.toHaveBeenCalled();
});

test("reading only moves forward, like listening", async () => {
  const [stale, other] = [open(readingView()), open(readingView())];
  other.answer(2);
  other.next();
  other.next();
  // The tab left behind on the first question joins the other one instead of taking it back.
  stale.next();
  expect(stale.getState()).toMatchObject({ index: 2, answers: { r16: 2 } });
  await settle();
  // Neither does a reload with a view from before all this.
  stale.stop();
  other.stop();
  const again = open(readingView());
  expect(again.getState().index).toBe(2);
  again.answer(3);
  expect(again.getState().answers).toEqual({ r16: 2, r20: null, r21: 3 });
});

test("finishing sends every unsent answer, then leaves nothing on the device", async () => {
  api.save.mockRejectedValue(unreachable());
  const session = open(withFirst({ heard: true }));
  session.answer(2);
  await settle();
  session.finish("done");
  session.finish("time");
  await settle();
  expect(api.finish).toHaveBeenCalledOnce();
  expect(api.finish).toHaveBeenCalledWith("t1", [expect.objectContaining({ itemId: "l1", position: 2 })], []);
  expect(session.getState()).toMatchObject({ finishing: "done", finished: true, notice: null });
  for (const key of ["attempt", "answers:t1", "progress:t1"]) expect(storage.getItem(key)).toBeNull();
});

test("a finish that doesn't get through keeps the answers and is repeated, also after a reload", async () => {
  api.save.mockRejectedValue(unreachable());
  api.finish.mockRejectedValue(unreachable());
  const session = open(withFirst({ heard: true }));
  session.answer(2);
  session.finish("done");
  await settle();
  expect(session.getState()).toMatchObject({ finishing: "done", finished: false, notice: "unreachable" });
  await vi.advanceTimersByTimeAsync(3_000);
  expect(api.finish).toHaveBeenCalledTimes(3);
  session.stop();

  api.finish.mockResolvedValue({ status: "finished" } as AttemptResult);
  clock = DEADLINE + 60_000;
  const again = open(withFirst({ heard: true }));
  expect(again.getState().finishing).toBe("done");
  await settle();
  expect(api.finish).toHaveBeenLastCalledWith("t1", [expect.objectContaining({ itemId: "l1", position: 2 })], []);
  expect(again.getState().finished).toBe(true);
});

test("a test whose time ran out while the learner was away is finished when they return", async () => {
  clock = DEADLINE;
  const session = open();
  await settle();
  expect(session.getState()).toMatchObject({ finishing: "time", finished: true });
});

test("an answer after the end is not taken; the test ends instead", async () => {
  const session = open(withFirst({ heard: true }));
  clock = DEADLINE + 1;
  session.answer(2);
  await settle();
  expect(api.finish).toHaveBeenCalledWith("t1", [], []);
  expect(session.getState()).toMatchObject({ finishing: "time", answers: { l1: null } });
});

test("a test finished elsewhere stops here and leaves nothing on the device", async () => {
  api.save.mockRejectedValue(new ApiError("finished"));
  const session = open(withFirst({ heard: true }));
  session.answer(2);
  await settle();
  expect(session.getState().finished).toBe(true);
  expect(storage.getItem("answers:t1")).toBeNull();
});

test("signed out: the answers stay and the learner is told", async () => {
  api.save.mockRejectedValue(new ApiError("signed-out"));
  const session = open(withFirst({ heard: true }));
  session.answer(2);
  await settle();
  expect(session.getState().notice).toBe("signed-out");
  expect(storage.getItem("answers:t1")).toContain('"l1"');
});

test("when another account is signed in, the answers stay and are not sent again and again", async () => {
  api.save.mockRejectedValue(new ApiError("other-account"));
  const session = open(withFirst({ heard: true }));
  session.answer(2);
  await settle();
  await vi.advanceTimersByTimeAsync(300_000);
  expect(api.save).toHaveBeenCalledOnce();
  expect(session.getState().notice).toBe("other-account");
  expect(storage.getItem("answers:t1")).toContain('"l1"');
});

test("when the server has no such test, the answers stay and it isn't blamed on another account", async () => {
  for (const call of [api.save, api.finish]) call.mockRejectedValue(new ApiError("missing"));
  const session = open(withFirst({ heard: true }));
  session.answer(2);
  await settle();
  await vi.advanceTimersByTimeAsync(300_000);
  expect(api.save).toHaveBeenCalledOnce();
  expect(session.getState().notice).toBe("missing");
  session.finish("done");
  await settle();
  await vi.advanceTimersByTimeAsync(300_000);
  expect(api.finish).toHaveBeenCalledOnce();
  expect(session.getState()).toMatchObject({ finished: false, notice: "missing" });
  expect(storage.getItem("answers:t1")).toContain('"l1"');
});

test("a leftover tab that finishes late doesn't touch the test started since", async () => {
  const session = open();
  storage.setItem("attempt", "t2");
  storage.setItem("answers:t2", "{}");
  session.finish("done");
  await settle();
  expect(session.getState().finished).toBe(true);
  expect([storage.getItem("attempt"), storage.getItem("answers:t2")]).toEqual(["t2", "{}"]);
  forgetAttempt(storage, "t2");
  expect(storage.getItem("attempt")).toBeNull();
});

test("a device holds an attempt that it remembers, or whose answers it still has", async () => {
  expect([holdsAttempt(storage, "t1"), holdsAttempt(storage, "t2")]).toEqual([true, false]);
  api.save.mockRejectedValue(unreachable());
  open(withFirst({ heard: true })).answer(2);
  storage.setItem("attempt", "t2");
  expect([holdsAttempt(storage, "t1"), holdsAttempt(storage, "t2")]).toEqual([true, true]);
  forgetAttempt(storage, "t1");
  expect(holdsAttempt(storage, "t1")).toBe(false);
});

test("a tab left behind takes over what another tab did, instead of undoing it", async () => {
  const [stale, other] = [open(), open()];
  other.recordingStarted();
  other.recordingEnded();
  other.answer(2);
  // The recording was heard in the other tab.
  expect(stale.mayPlay("l1")).toBe(false);
  expect(stale.getState()).toMatchObject({ heard: { l1: "played" }, answers: { l1: 2 } });
  other.next();
  other.recordingStarted();
  other.recordingEnded();
  other.next();
  stale.answer(3);
  stale.next();
  expect(stale.getState()).toMatchObject({ index: 2, heard: { l1: "played", l2: "played" } });
  expect([stale.mayPlay("l2"), stale.mayPlay("l3")]).toEqual([false, true]);
  stale.stop();
  other.stop();
  expect(open().getState()).toMatchObject({ index: 2, heard: { l1: "played", l2: "played" } });
});

test("coming back to a tab finds a test that another tab is finishing", async () => {
  api.finish.mockRejectedValue(unreachable());
  const [stale, other] = [open(), open()];
  other.finish("done");
  stale.refresh();
  expect(stale.getState().finishing).toBe("done");
});

test("a failed recording stays failed, whichever tab writes last", async () => {
  const [one, two] = [open(), open()];
  one.recordingStarted();
  two.recordingFailed();
  one.recordingEnded();
  one.refresh();
  expect(one.getState().heard.l1).toBe("failed");
});

test("a recording that failed in another tab gets its transcript in this one too", async () => {
  const [here, other] = [open(), open()];
  other.recordingFailed();
  await settle();
  other.stop();
  api.heard.mockClear();
  here.refresh();
  await settle();
  expect(api.heard).toHaveBeenCalledWith("t1", "l1", true);
  expect(here.getState()).toMatchObject({ heard: { l1: "failed" }, transcripts: { l1: "Bonjour" } });
});

test("no transcript is asked for once another tab is finishing the test", async () => {
  api.finish.mockRejectedValue(unreachable());
  const [here, other] = [open(), open()];
  other.recordingFailed();
  await settle();
  other.finish("done");
  other.stop();
  api.heard.mockClear();
  here.refresh();
  await settle();
  expect(here.getState().finishing).toBe("done");
  expect(api.heard).not.toHaveBeenCalled();
});

test("calls still on their way when the test closes write nothing back", async () => {
  const arrivals: (() => void)[] = [];
  const later = () => new Promise<undefined>((resolve) => arrivals.push(() => resolve(undefined)));
  api.save.mockImplementation(later);
  api.heard.mockImplementation(later);
  const session = open();
  await settle();
  session.recordingStarted();
  session.recordingEnded();
  session.answer(2);
  await settle();
  expect(arrivals).toHaveLength(2);
  session.finish("done");
  await settle();
  arrivals.forEach((arrive) => arrive());
  await settle();
  session.answer(3);
  session.recordingFailed();
  await settle();
  for (const key of ["attempt", "answers:t1", "progress:t1"]) expect(storage.getItem(key)).toBeNull();
  expect(session.getState()).toMatchObject({ finished: true, notice: null });
});

test("a fault on our side is repeated, a rejected request only when asked", async () => {
  api.finish.mockRejectedValue(new ApiError("server"));
  const session = open(withFirst({ heard: true }));
  session.answer(2);
  session.finish("done");
  await settle();
  expect(session.getState().notice).toBe("server");
  await vi.advanceTimersByTimeAsync(1_000);
  expect(api.finish).toHaveBeenCalledTimes(2);
  api.finish.mockRejectedValue(new ApiError("rejected"));
  await vi.advanceTimersByTimeAsync(2_000);
  expect(session.getState().notice).toBe("rejected");
  await vi.advanceTimersByTimeAsync(300_000);
  expect(api.finish).toHaveBeenCalledTimes(3);
  expect(storage.getItem("answers:t1")).toContain('"l1"');
  api.finish.mockResolvedValue({ status: "finished" } as AttemptResult);
  session.retryFinish();
  await settle();
  expect(session.getState().finished).toBe(true);
});
