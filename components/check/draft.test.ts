import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, type FailureReason } from "@/components/test-runner/api";
import type { KeyValue } from "@/components/test-runner/learner-storage";
import { memoryStorage } from "@/components/test-runner/test-storage";
import type { CheckApi } from "./api";
import { createDraft } from "./draft";

let storage: KeyValue;
let page: EventTarget & { visibilityState?: string };
const api = { saveDraft: vi.fn<CheckApi["saveDraft"]>(), submitWriting: vi.fn<CheckApi["submitWriting"]>() };
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", page);
  storage = memoryStorage();
  api.saveDraft.mockReset().mockResolvedValue(undefined);
  api.submitWriting.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The page as it opens, with the text that the server had when it made the page. */
function open(saved = "") {
  const draft = createDraft({ checkId: "c1", saved, storage, api });
  draft.start();
  return draft;
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const fails = (reason: FailureReason) => () => Promise.reject(new ApiError(reason));
const sent = () => api.saveDraft.mock.calls.map(([, text]) => text);

test("text not yet sent wins over the server's after a reload", async () => {
  api.saveDraft.mockImplementation(fails("unreachable"));
  const before = open("Salut");
  before.change("Salut Nora");
  await wait(1_000);
  before.stop();
  api.saveDraft.mockReset().mockResolvedValue(undefined);
  const after = open("Salut");
  expect(after.text()).toBe("Salut Nora");
  // And it is sent without waiting for another key.
  await wait(0);
  expect(sent()).toEqual(["Salut Nora"]);
});

test("text the server has gives way to the server's newer one", async () => {
  const before = open();
  before.change("Salut");
  await wait(1_000);
  before.stop();
  expect(open("Salut Nora, from the phone").text()).toBe("Salut Nora, from the phone");
});

test("a page the browser kept from before doesn't bring back the older text", async () => {
  const before = open();
  for (const text of ["Salut", "Salut Nora"]) {
    before.change(text);
    await wait(1_000);
  }
  before.stop();
  for (const old of ["", "Salut", "Salut Nora"]) expect(open(old).text()).toBe("Salut Nora");
});

test("typing sends once, a second after the last key", async () => {
  const draft = open();
  for (const text of ["S", "Sa", "Sal"]) {
    draft.change(text);
    await wait(900);
  }
  expect(sent()).toEqual([]);
  await wait(100);
  expect(sent()).toEqual(["Sal"]);
  await wait(60_000);
  expect(sent()).toEqual(["Sal"]);
});

test("text typed while a save is on its way is sent after it", async () => {
  let arrive = () => {};
  api.saveDraft.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  draft.change("Salut Nora");
  arrive();
  await wait(1_000);
  expect(sent()).toEqual(["Salut", "Salut Nora"]);
});

test("leaving the page sends at once what is still waiting", async () => {
  const draft = open();
  draft.change("Salut");
  draft.stop();
  expect(sent()).toEqual(["Salut"]);
  // Heard back after the page had gone: the next one need not send it again.
  await wait(0);
  open("Salut");
  await wait(0);
  expect(sent()).toEqual(["Salut"]);
});

test("a failed save says why, and tries again by itself", async () => {
  api.saveDraft.mockImplementationOnce(fails("unreachable"));
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  expect(draft.getState().notice).toBe("unreachable");
  await wait(1_000);
  expect(sent()).toEqual(["Salut", "Salut"]);
  expect(draft.getState().notice).toBeNull();
});

test("a failed submit keeps the text on the device, and the next one sends it", async () => {
  api.submitWriting.mockImplementationOnce(fails("unreachable"));
  const draft = open();
  draft.change("Salut");
  await draft.submit();
  expect(draft.getState()).toMatchObject({ submitNotice: "unreachable", submitting: false, done: false });
  // What is still on the device: the server has nothing yet.
  expect(createDraft({ checkId: "c1", saved: "", storage, api }).text()).toBe("Salut");
  // A draft that gets through meanwhile doesn't mean that the part is finished.
  await wait(1_000);
  expect(sent()).toEqual(["Salut"]);
  expect(draft.getState().submitNotice).toBe("unreachable");

  await draft.submit();
  expect(api.submitWriting.mock.lastCall).toEqual(["c1", "Salut"]);
  expect(draft.getState()).toMatchObject({ submitNotice: null, done: true });
  expect(storage.getItem("draft:c1")).toBeNull();
});

test("submit counts as done when another tab submitted first", async () => {
  api.submitWriting.mockImplementation(fails("finished"));
  const draft = open();
  draft.change("Salut");
  await draft.submit();
  expect(draft.getState()).toMatchObject({ submitNotice: null, done: true });
  expect(storage.getItem("draft:c1")).toBeNull();
});

test("a save refused because another device submitted first moves on too", async () => {
  api.saveDraft.mockImplementation(fails("finished"));
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  expect(draft.getState()).toMatchObject({ notice: null, done: true });
  expect(storage.getItem("draft:c1")).toBeNull();
});

test("nothing is stored or sent again once the text is submitted", async () => {
  let arrive = () => {};
  api.saveDraft.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  await draft.submit();
  arrive();
  draft.change("Salut Nora");
  await wait(60_000);
  draft.stop();
  expect(sent()).toEqual(["Salut"]);
  expect(storage.getItem("draft:c1")).toBeNull();
});

test("two tabs of one browser have the same text, so neither submits an old one", async () => {
  const [one, two] = [open(), open()];
  one.change("Salut Nora");
  two.refresh();
  expect(two.text()).toBe("Salut Nora");
  await two.submit();
  expect(api.submitWriting.mock.calls).toEqual([["c1", "Salut Nora"]]);
});

test("the clock starts with the first key, and a reload doesn't start it again", async () => {
  vi.setSystemTime(1_000_000);
  const draft = open();
  expect(draft.getState().startedAt).toBeNull();
  await wait(5_000);
  draft.change("S");
  await wait(5_000);
  draft.change("Sa");
  expect(draft.getState().startedAt).toBe(1_005_000);
  draft.stop();
  expect(open("Sa").getState().startedAt).toBe(1_005_000);
});
