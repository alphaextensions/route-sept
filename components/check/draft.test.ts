import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, type FailureReason } from "@/components/test-runner/api";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { memoryStorage } from "@/components/test-runner/test-storage";
import type { Draft, DraftInput } from "@/lib/checks/types";
import type { CheckApi } from "./api";
import { createDraft, forgetOtherDrafts, isUnsent } from "./draft";

/** What the server holds. */
let server: Draft;
/** Like save_check_draft: a higher revision is taken, unless another device wrote something that this one hasn't seen. */
function store({ body, rev, base, writer }: DraftInput): Draft {
  if (rev > server.rev && (server.rev <= base || server.writer === writer)) server = { text: body, rev, writer };
  return server;
}
/** Another device has written this. */
const phone = (text: string, rev: number) => (server = { text, rev, writer: "phone" });
let storage: ReturnType<typeof memoryStorage>;
let page: EventTarget & { visibilityState?: string };
const api = {
  loadDraft: vi.fn<CheckApi["loadDraft"]>(),
  saveDraft: vi.fn<CheckApi["saveDraft"]>(),
  submitWriting: vi.fn<CheckApi["submitWriting"]>(),
};
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", page);
  storage = memoryStorage();
  server = { text: "", rev: 0, writer: null };
  api.loadDraft.mockReset().mockImplementation(async () => server);
  api.saveDraft.mockReset().mockImplementation(async (_, input) => store(input));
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
const sent = () => api.saveDraft.mock.calls.map(([, { body, rev }]) => [body, rev]);
/** What the server has, whoever wrote it. */
const held = () => ({ text: server.text, rev: server.rev });
/** What the learner sees: the text, and the other one when there is a choice to make. */
const seen = ({ getState }: ReturnType<typeof open>) => [getState().text, getState().other?.text ?? null];
/** The next save reaches the server, or is lost, only when told to. */
function holdNextSave() {
  let arrive!: () => void;
  let lose!: () => void;
  api.saveDraft.mockImplementationOnce(
    (_, input) =>
      new Promise((resolve, reject) => {
        arrive = () => resolve(store(input));
        lose = () => reject(new ApiError("unreachable"));
      }),
  );
  return { arrive: () => arrive(), lose: () => lose() };
}

test("text not yet sent wins over the server's after a reload", async () => {
  phone("Salut", 1);
  api.saveDraft.mockImplementation(fails("unreachable"));
  const before = open();
  before.change("Salut Nora");
  await wait(1_000);
  before.stop();
  api.saveDraft.mockImplementation(async (_, input) => store(input));
  const after = open();
  expect(after.text()).toBe("Salut Nora");
  // And it is sent without waiting for another key.
  await wait(0);
  expect(held()).toEqual({ text: "Salut Nora", rev: 2 });
});

test("text the server has gives way to the server's newer one", async () => {
  const before = open();
  before.change("Salut");
  await wait(1_000);
  before.stop();
  phone("Salut Nora, from the phone", 2);
  expect(open().text()).toBe("Salut Nora, from the phone");
  // Also when it is an earlier text, or no text, that the phone went back to.
  for (const [i, text] of ["Salut", ""].entries()) {
    phone(text, 3 + i);
    expect(open().text()).toBe(text);
  }
});


test("text taken over from another device is what submit sends", async () => {
  const before = open();
  before.change("Old, from the laptop");
  await wait(1_000);
  before.stop();
  phone("New, from the phone", 2);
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
  phone("New, from the phone", 2);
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
  for (const old of [{ text: "", rev: 0, writer: null }, { ...server, text: "Salut", rev: 1 }, server]) expect(open(old).text()).toBe("Salut Nora");
  // Nor does it miss what another device has written since.
  phone("Phone", 9);
  const kept = open({ text: "", rev: 0, writer: null });
  await wait(0);
  expect(kept.text()).toBe("Phone");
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
  expect(held()).toEqual({ text: "Salut Nora", rev: 2 });
  store(api.saveDraft.mock.calls[0][1]); // now it arrives
  expect(server.text).toBe("Salut Nora");
  draft.stop();
  expect(open().text()).toBe("Salut Nora");
});

/** A page left open with nothing unsent, while the phone went on. */
async function idleTab() {
  const draft = open();
  draft.change("Laptop");
  await wait(1_000);
  phone("Phone, longer", 8);
  return draft;
}

test("typing in a tab left open asks which text to keep, and sends nothing until then", async () => {
  const draft = await idleTab();
  draft.change("Laptop!");
  await wait(1_000);
  expect(seen(draft)).toEqual(["Laptop!", "Phone, longer"]);
  const before = sent().length;
  draft.change("Laptop!!");
  draft.leave();
  await wait(60_000);
  expect(sent()).toHaveLength(before);
  expect(held()).toEqual({ text: "Phone, longer", rev: 8 });
  // What was typed meanwhile is on the device, and the question is still there after a reload.
  draft.stop();
  expect(seen(open())).toEqual(["Laptop!!", "Phone, longer"]);
});

test.each([
  ["mine", "Laptop!"],
  ["other", "Phone, longer"],
] as const)("choosing %s gives that text a revision above both, once", async (choice, text) => {
  const draft = await idleTab();
  draft.change("Laptop!");
  await wait(1_000);
  draft.choose(choice);
  expect(seen(draft)).toEqual([text, null]);
  await wait(60_000);
  expect(held()).toEqual({ text, rev: 9 });
  expect(sent().slice(2)).toEqual([[text, 9]]);
  // The next change goes straight through, also after a reload.
  draft.stop();
  const after = open();
  after.change("More");
  await wait(1_000);
  expect(held()).toEqual({ text: "More", rev: 10 });
  expect(seen(after)).toEqual(["More", null]);
});

test("a choice made after many more changes here is still above both", async () => {
  const draft = await idleTab();
  for (let i = 1; i <= 20; i++) draft.change("Laptop" + "!".repeat(i));
  await wait(1_000);
  expect(seen(draft)).toEqual(["Laptop" + "!".repeat(20), "Phone, longer"]);
  draft.choose("other");
  await wait(0);
  expect(held()).toEqual({ text: "Phone, longer", rev: 22 });
});

test("when the phone goes on during the question, the choice asks again instead of replacing that", async () => {
  const draft = await idleTab();
  draft.change("Laptop!");
  await wait(1_000);
  phone("Phone, longer still", 30);
  draft.choose("mine");
  await wait(60_000);
  expect(server.text).toBe("Phone, longer still");
  expect(seen(draft)).toEqual(["Laptop!", "Phone, longer still"]);
  // Looking at the page again brings the question up to date.
  phone("Phone, the end", 40);
  draft.look();
  await wait(0);
  expect(seen(draft)).toEqual(["Laptop!", "Phone, the end"]);
});

test("finishing in a tab left open asks first, and submits only what was chosen", async () => {
  const draft = await idleTab();
  await draft.submit();
  expect(seen(draft)).toEqual(["Laptop", "Phone, longer"]);
  expect(draft.getState()).toMatchObject({ submitting: false, done: false });
  // Pressing it again doesn't get past the question.
  await draft.submit();
  expect(api.submitWriting).not.toHaveBeenCalled();
  // Nor does a look at the page answer it.
  phone("Phone, the end", 9);
  draft.look();
  await wait(0);
  expect(seen(draft)).toEqual(["Laptop", "Phone, the end"]);
  draft.choose("other");
  await draft.submit();
  expect(api.submitWriting.mock.calls).toEqual([["c1", "Phone, the end"]]);
  expect(draft.getState().done).toBe(true);
});

test("finishing asks also when the page is being looked at again at that moment", async () => {
  const draft = await idleTab();
  draft.look();
  await draft.submit();
  expect(seen(draft)).toEqual(["Laptop", "Phone, longer"]);
  expect(api.submitWriting).not.toHaveBeenCalled();
});

test("finishing doesn't submit when the check can't be made", async () => {
  const draft = await idleTab();
  api.loadDraft.mockImplementationOnce(fails("unreachable"));
  await draft.submit();
  expect(api.submitWriting).not.toHaveBeenCalled();
  expect(draft.getState()).toMatchObject({ submitNotice: "unreachable", submitting: false, done: false });
});

test("looking at the page again takes over the newer text when nothing is unsent", async () => {
  const draft = await idleTab();
  draft.look();
  await wait(0);
  expect(seen(draft)).toEqual(["Phone, longer", null]);
  draft.change("Phone, longer, and here");
  await wait(1_000);
  expect(held()).toEqual({ text: "Phone, longer, and here", rev: 9 });
  // With nothing new, or no connection, nothing changes.
  api.loadDraft.mockImplementationOnce(fails("unreachable"));
  for (let i = 0; i < 2; i++) {
    draft.look();
    await wait(0);
  }
  expect(draft.getState()).toMatchObject({ text: "Phone, longer, and here", other: null, notice: null });
  expect(sent()).toHaveLength(2);
});

test("looking at the page again sends what is unsent, and asks if there is a newer text", async () => {
  const draft = await idleTab();
  draft.change("Laptop!");
  draft.look();
  await wait(0);
  expect(seen(draft)).toEqual(["Laptop!", "Phone, longer"]);
  expect(server.text).toBe("Phone, longer");
});

test("what is typed while the page asks the server isn't replaced by the answer", async () => {
  const draft = await idleTab();
  draft.look();
  draft.change("Laptop!");
  await wait(0);
  expect(seen(draft)).toEqual(["Laptop!", "Phone, longer"]);
});

test("looking again moves on when the text was submitted elsewhere", async () => {
  const draft = await idleTab();
  api.loadDraft.mockImplementationOnce(fails("finished"));
  draft.look();
  await wait(0);
  expect(draft.getState().done).toBe(true);
});

// The phone may have made more changes, as many, or fewer: a count doesn't say whose words matter.
test.each([1, 3, 30])("words typed offline and %i changes elsewhere: both are there after a reload", async (rev) => {
  api.saveDraft.mockImplementation(fails("unreachable"));
  const before = open();
  for (const text of ["O", "Of", "Offline"]) before.change(text);
  await wait(1_000);
  before.stop();
  api.saveDraft.mockImplementation(async (_, input) => store(input));
  phone("Phone", rev);
  const after = open();
  await wait(60_000);
  expect(seen(after)).toEqual(["Offline", "Phone"]);
  expect(held()).toEqual({ text: "Phone", rev });
});

test("fewer changes elsewhere aren't replaced either when the connection returns", async () => {
  api.saveDraft.mockImplementation(fails("unreachable"));
  const draft = open();
  for (const text of ["O", "Of", "Offline"]) draft.change(text);
  await wait(1_000);
  phone("Phone", 1);
  api.saveDraft.mockImplementation(async (_, input) => store(input));
  await wait(60_000);
  expect(seen(draft)).toEqual(["Offline", "Phone"]);
  expect(held()).toEqual({ text: "Phone", rev: 1 });
});

test.each([1, 2, 7])("two identical texts are no question, with revision %i elsewhere", async (rev) => {
  api.saveDraft.mockImplementationOnce(fails("unreachable"));
  const draft = open();
  for (const text of ["Salu", "Salut"]) draft.change(text);
  phone("Salut", rev);
  await wait(60_000);
  expect(seen(draft)).toEqual(["Salut", null]);
  await draft.submit();
  expect(api.submitWriting.mock.calls).toEqual([["c1", "Salut"]]);
});

test.each(["Salut", "Salut Nora"])("the lost answer of a save sent while closing is no question: %s", async (text) => {
  api.saveDraft.mockImplementation(fails("unreachable")).mockImplementationOnce((_, input) => {
    store(input);
    return fails("unreachable")();
  });
  const before = open();
  before.change("Salut");
  before.leave();
  await wait(0);
  before.change(text);
  before.stop();
  await wait(0);
  expect(held()).toEqual({ text: "Salut", rev: 1 });
  api.saveDraft.mockImplementation(async (_, input) => store(input));
  const after = open();
  await wait(1_000);
  expect(seen(after)).toEqual([text, null]);
  expect(server.text).toBe(text);
});

test("the same text from another device is no question for what was typed after it", async () => {
  const save = holdNextSave();
  const draft = open();
  draft.change("Salut");
  await wait(1_000);
  draft.change("Salut Nora");
  phone("Salut", 5);
  save.arrive();
  await wait(1_000);
  expect(seen(draft)).toEqual(["Salut Nora", null]);
  expect(held()).toEqual({ text: "Salut Nora", rev: 6 });
});

test("two devices with the page open and typed on in turn ask, and never send by themselves in a circle", async () => {
  const laptop = open();
  const own = storage;
  storage = memoryStorage();
  const other = open();
  laptop.change("Laptop");
  other.change("Phone");
  await wait(60_000);
  expect(seen(laptop)).toEqual(["Laptop", null]);
  expect(seen(other)).toEqual(["Phone", "Laptop"]);
  expect(sent()).toHaveLength(2);
  other.choose("mine");
  await wait(60_000);
  expect(server.text).toBe("Phone");
  laptop.change("Laptop!");
  await wait(60_000);
  expect(seen(laptop)).toEqual(["Laptop!", "Phone"]);
  // The phone's text becomes the laptop's too. Going on on the phone is then no question: nothing there is new to it.
  laptop.choose("other");
  await wait(60_000);
  other.change("Phone!");
  await wait(60_000);
  expect(seen(other)).toEqual(["Phone!", null]);
  expect(server.text).toBe("Phone!");
  expect(sent()).toHaveLength(7);
  storage = own;
});

test("a choice made in one tab is made in the other too", async () => {
  const [one, two] = [await idleTab(), open({ text: "Laptop", rev: 1, writer: null })];
  one.change("Laptop!");
  two.refresh();
  await wait(1_000);
  two.look();
  await wait(0);
  expect([seen(one), seen(two)]).toEqual(Array(2).fill(["Laptop!", "Phone, longer"]));
  two.choose("mine");
  one.refresh();
  expect(seen(one)).toEqual(["Laptop!", null]);
  await wait(60_000);
  expect(server.text).toBe("Laptop!");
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
  expect(held()).toEqual({ text: "Salut Nora", rev: 2 });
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

test("what one tab has sent isn't unsent in another, so the phone's text is no question there", async () => {
  const [one, two] = [open(), open()];
  one.change("Salut");
  two.refresh();
  await wait(1_000);
  two.refresh();
  phone("Phone", 5);
  two.look();
  await wait(0);
  expect(seen(two)).toEqual(["Phone", null]);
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

test("drafts of earlier tests go from the device; this one's and a newer one's stay", () => {
  const begun = "2026-03-01T10:00:00.000Z";
  const at = (iso: string) => JSON.stringify({ text: "x", startedAt: Date.parse(iso) });
  const learner = learnerStorage("ana", () => storage);
  learner.setItem("draft:earlier", at("2026-02-01T10:00:00.000Z"));
  learner.setItem("draft:never-typed-here", JSON.stringify({ text: "x", startedAt: null }));
  learner.setItem("draft:this", at("2026-02-28T10:00:00.000Z")); // by a clock that is a day behind
  learner.setItem("draft:newer", at("2026-03-02T10:00:00.000Z")); // an old page of this test is still open
  learner.setItem("device", "laptop");
  const other = learnerStorage("ben", () => storage);
  other.setItem("draft:earlier", at("2026-02-01T10:00:00.000Z"));
  forgetOtherDrafts(learner, "this", begun);
  expect(learner.keys().toSorted()).toEqual(["device", "draft:newer", "draft:this"]);
  expect(other.keys()).toEqual(["draft:earlier"]);
});

test("it says whether the server lacks something, on the screen and from outside", async () => {
  const draft = open();
  expect([draft.getState().unsent, isUnsent(storage, "draft:c1")]).toEqual([false, false]);
  api.saveDraft.mockImplementation(fails("unreachable"));
  draft.change("Salut");
  expect([draft.getState().unsent, isUnsent(storage, "draft:c1")]).toEqual([true, true]);
  await wait(1_000);
  expect(draft.getState().unsent).toBe(true);
  api.saveDraft.mockImplementation(async (_, input) => store(input));
  await wait(2_000);
  expect([draft.getState().unsent, isUnsent(storage, "draft:c1")]).toEqual([false, false]);
});
