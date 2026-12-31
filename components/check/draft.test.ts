import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, type FailureReason } from "@/components/test-runner/api";
import type { KeyValue } from "@/components/test-runner/learner-storage";
import { memoryStorage } from "@/components/test-runner/test-storage";
import type { CheckApi } from "./api";
import { createDraft } from "./draft";

/** What the server holds. It takes a draft only when its revision is higher than the stored one. */
let server: { text: string; rev: number };
function store(text: string, rev: number) {
  if (rev > server.rev) server = { text, rev };
  return { saved: server.text === text, rev: server.rev };
}
let storage: KeyValue;
let page: EventTarget & { visibilityState?: string };
const api = { saveDraft: vi.fn<CheckApi["saveDraft"]>(), submitWriting: vi.fn<CheckApi["submitWriting"]>() };
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", page);
  storage = memoryStorage();
  server = { text: "", rev: 0 };
  api.saveDraft.mockReset().mockImplementation(async (_, text, rev) => store(text, rev));
  api.submitWriting.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The page as it opens, with the text that the server has, or had when the browser kept the page. */
function open(saved = server) {
  const draft = createDraft({ checkId: "c1", saved, storage, api });
  draft.start();
  return draft;
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const fails = (reason: FailureReason) => () => Promise.reject(new ApiError(reason));
const sent = () => api.saveDraft.mock.calls.map(([, text, rev]) => [text, rev]);
/** The next save reaches the server, or is lost, only when told to. */
function holdNextSave() {
  let arrive!: () => void;
  let lose!: () => void;
  api.saveDraft.mockImplementationOnce(
    (_, text, rev) =>
      new Promise((resolve, reject) => {
        arrive = () => resolve(store(text, rev));
        lose = () => reject(new ApiError("unreachable"));
      }),
  );
  return { arrive: () => arrive(), lose: () => lose() };
}

test("text not yet sent wins over the server's after a reload", async () => {
  server = { text: "Salut", rev: 1 };
  api.saveDraft.mockImplementationOnce(fails("unreachable"));
  const before = open();
  before.change("Salut Nora");
  await wait(1_000);
  before.stop();
  server = { text: "Salut", rev: 1 }; // and nothing of it arrived
  const after = open();
  expect(after.text()).toBe("Salut Nora");
  // And it is sent without waiting for another key.
  await wait(0);
  expect(server).toEqual({ text: "Salut Nora", rev: 2 });
});

test("text the server has gives way to the server's newer one", async () => {
  const before = open();
  before.change("Salut");
  await wait(1_000);
  before.stop();
  server = { text: "Salut Nora, from the phone", rev: 2 };
  expect(open().text()).toBe("Salut Nora, from the phone");
  // Also when it is an earlier text, or no text, that the phone went back to.
  for (const [i, text] of ["Salut", ""].entries()) {
    server = { text, rev: 3 + i };
    expect(open().text()).toBe(text);
  }
});

test("with the same revision on both, the server's text wins", async () => {
  api.saveDraft.mockImplementation(fails("unreachable"));
  const before = open();
  before.change("Salut");
  before.stop();
  server = { text: "Bonjour", rev: 1 };
  expect(open().text()).toBe("Bonjour");
});

test("text taken over from another device is what submit sends", async () => {
  const before = open();
  before.change("Old, from the laptop");
  await wait(1_000);
  before.stop();
  server = { text: "New, from the phone", rev: 2 };
  const after = open();
  expect(after.text()).toBe("New, from the phone");
  await after.submit();
  expect(api.submitWriting.mock.calls).toEqual([["c1", "New, from the phone"]]);
});

test("text taken over stays when another tab stores something, and is stored on this device at once", async () => {
  const before = open();
  before.change("Old, from the laptop");
  await wait(1_000);
  before.stop();
  server = { text: "New, from the phone", rev: 2 };
  // Before the page has started, only the old text is stored.
  const unstarted = createDraft({ checkId: "c1", saved: server, storage, api });
  unstarted.refresh();
  expect(unstarted.text()).toBe("New, from the phone");
  const after = open();
  after.refresh();
  expect(after.text()).toBe("New, from the phone");
  expect(JSON.parse(storage.getItem("draft:c1")!)).toMatchObject({ text: "New, from the phone", rev: 2 });
});

test("a page the browser kept from before doesn't bring back the older text", async () => {
  const before = open();
  for (const text of ["Salut", "Salut Nora"]) {
    before.change(text);
    await wait(1_000);
  }
  before.stop();
  for (const old of [{ text: "", rev: 0 }, { text: "Salut", rev: 1 }, server]) expect(open(old).text()).toBe("Salut Nora");
});

test("typing sends once, a second after the last key", async () => {
  const draft = open();
  for (const text of ["S", "Sa", "Sal"]) {
    draft.change(text);
    await wait(900);
  }
  expect(sent()).toEqual([]);
  await wait(100);
  expect(sent()).toEqual([["Sal", 3]]);
  await wait(60_000);
  expect(sent()).toEqual([["Sal", 3]]);
});

test("text typed while a save is on its way is sent after it", async () => {
  const save = holdNextSave();
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  draft.change("Salut Nora");
  save.arrive();
  await wait(1_000);
  expect(sent()).toEqual([["Salut", 1], ["Salut Nora", 2]]);
});

test("a save that was given up but arrives late undoes nothing, also after a reload", async () => {
  const late = holdNextSave();
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  late.lose();
  draft.change("Salut Nora");
  await wait(1_000);
  expect(server).toEqual({ text: "Salut Nora", rev: 2 });
  store("Salut", 1); // now it arrives
  expect(server.text).toBe("Salut Nora");
  draft.stop();
  expect(open().text()).toBe("Salut Nora");
});

test("when another device wrote meanwhile, the text on this screen is sent once more and wins", async () => {
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  server = { text: "From the phone", rev: 8 };
  draft.change("Salut Nora");
  await wait(1_000);
  expect(sent()).toEqual([["Salut", 1], ["Salut Nora", 2], ["Salut Nora", 9]]);
  expect(server).toEqual({ text: "Salut Nora", rev: 9 });
  await wait(60_000);
  expect(sent()).toHaveLength(3);
  draft.stop();
  expect(open().text()).toBe("Salut Nora");
  // The next change goes straight through.
  const again = open();
  again.change("Salut Nora !");
  await wait(1_000);
  expect(sent().slice(3)).toEqual([["Salut Nora !", 10]]);
});

test("leaving the page sends at once what is still waiting", async () => {
  const draft = open();
  draft.change("Salut");
  draft.stop();
  expect(sent()).toEqual([["Salut", 1]]);
  // The next page has it from the server, and need not send it again.
  await wait(0);
  open();
  await wait(0);
  expect(sent()).toEqual([["Salut", 1]]);
});

test("closing the page during a save sends the newest text without waiting for it", async () => {
  const save = holdNextSave();
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  draft.change("Salut Nora");
  draft.leave();
  expect(sent()).toEqual([["Salut", 1], ["Salut Nora", 2]]);
  // The older one arrives last.
  await wait(0);
  save.arrive();
  await wait(60_000);
  expect(server).toEqual({ text: "Salut Nora", rev: 2 });
  expect(draft.text()).toBe("Salut Nora");
  expect(sent()).toHaveLength(2);
});

test("a page put away without a connection sends its text once it is back", async () => {
  api.saveDraft.mockImplementationOnce(fails("unreachable"));
  const draft = open();
  draft.change("Salut");
  draft.leave();
  await wait(1_000);
  expect(server.text).toBe("Salut");
});

test("a failed save says why, and tries again by itself", async () => {
  api.saveDraft.mockImplementationOnce(fails("unreachable"));
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  expect(draft.getState().notice).toBe("unreachable");
  await wait(1_000);
  expect(sent()).toEqual([["Salut", 1], ["Salut", 1]]);
  expect(draft.getState().notice).toBeNull();
});

test("a failed submit keeps the text on the device, and the next one sends it", async () => {
  api.submitWriting.mockImplementationOnce(fails("unreachable"));
  const draft = open();
  draft.change("Salut");
  await draft.submit();
  expect(draft.getState()).toMatchObject({ submitNotice: "unreachable", submitting: false, done: false });
  // What is still on the device: the server has nothing yet.
  expect(createDraft({ checkId: "c1", saved: server, storage, api }).text()).toBe("Salut");
  // A draft that gets through meanwhile doesn't mean that the part is finished.
  await wait(1_000);
  expect(sent()).toEqual([["Salut", 1]]);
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
  const save = holdNextSave();
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  await draft.submit();
  save.arrive();
  draft.change("Salut Nora");
  await wait(60_000);
  draft.stop();
  expect(sent()).toEqual([["Salut", 1]]);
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
  expect(open().getState().startedAt).toBe(1_005_000);
});
