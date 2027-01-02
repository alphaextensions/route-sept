import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createDraft } from "@/components/check/draft";
import { ApiError } from "@/components/test-runner/api";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { memoryStorage } from "@/components/test-runner/test-storage";
import type { Draft, DraftInput } from "@/lib/checks/types";
import type { Progress, StepInput } from "@/lib/course/progress";
import { isBehind, shownOf } from "./behind";
import { createOutbox, isAnswered } from "./outbox";

const none = { runFirstRight: null, runMarked: null, firstRight: null, marked: null, doneAt: null };
const ANSWERS = { c1: { right: true, tries: 1 } };
const empty: Draft = { text: "", rev: 0, writer: null };

let down: ApiError | null;
let texts: Record<string, Draft>;
let saves: [string, StepInput][];
let storage: ReturnType<typeof learnerStorage>;
const boxes: { stop(): void }[] = [];
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** The server's side of one lesson. */
const api = (lesson: string) => ({
  async save(input: StepInput): Promise<Progress> {
    if (down) throw down;
    saves.push([lesson, input]);
    const { run, step, answers } = input;
    return { run, step, answers, ...none };
  },
  async loadDraft(step: string): Promise<Draft> {
    if (down) throw down;
    return texts[`${lesson} ${step}`] ?? empty;
  },
  async saveDraft(step: string, { body, rev, base, writer }: DraftInput): Promise<Draft> {
    if (down) throw down;
    const kept = texts[`${lesson} ${step}`] ?? empty;
    if (rev > kept.rev && (kept.rev <= base || kept.writer === writer)) texts[`${lesson} ${step}`] = { text: body, rev, writer };
    return texts[`${lesson} ${step}`] ?? kept;
  },
});
const reviews: [string, object][] = [];
async function review(card: string, answer: object) {
  if (down) throw down;
  if (card === "gone") throw new ApiError("missing");
  reviews.push([card, answer]);
}
function open(...now: Parameters<ReturnType<typeof createOutbox>["start"]>) {
  const onSent = vi.fn();
  const outbox = createOutbox({ storage, api, review, onSent });
  outbox.start(...now);
  boxes.push(outbox);
  return { outbox, onSent };
}
/** A text typed in a lesson while there was no connection. */
async function writeOffline(text: string, lesson = "m01-l3", step = "w1") {
  down = new ApiError("unreachable");
  const draft = createDraft({ checkId: step, saved: empty, storage, api: api(lesson), key: `work:${lesson}:${step}` });
  draft.start();
  draft.change(text);
  await settle(1_000);
  draft.stop();
  await settle();
}
const unsentProgress = { run: 1, step: 4, answers: ANSWERS, done: false, unsaved: true, slips: ["g1"] };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  const device = memoryStorage();
  storage = learnerStorage("a", () => device);
  down = null;
  texts = {};
  saves = [];
  reviews.length = 0;
});
afterEach(() => {
  boxes.splice(0).forEach((box) => box.stop());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("with nothing unsent, it sends nothing", async () => {
  storage.setItem("lesson:m01-l1", JSON.stringify({ ...unsentProgress, unsaved: false }));
  const { outbox, onSent } = open();
  await settle();
  expect(outbox.getState()).toEqual({ unsent: false, items: [] });
  expect(saves).toEqual([]);
  expect(onSent).not.toHaveBeenCalled();
});

test("a text written offline and left there is sent from any page of the course", async () => {
  await writeOffline("Bonjour Clara");
  down = null;
  const { outbox } = open();
  expect(outbox.getState().unsent).toBe(true);
  await settle();
  expect(texts["m01-l3 w1"].text).toBe("Bonjour Clara");
  expect(outbox.getState()).toEqual({ unsent: false, items: [] });
});

test("a listening paper that ended offline is sent with what was read as text", async () => {
  storage.setItem("lesson:x01-listening", JSON.stringify({ run: 1, step: 39, answers: ANSWERS, done: true, asText: ["q2"], unsaved: true, slips: [] }));
  open();
  await settle();
  expect(saves).toEqual([["x01-listening", { run: 1, step: 39, answers: ANSWERS, done: true, asText: ["q2"] }]]);
});

test("still offline, it says so, and sends it when the connection returns", async () => {
  await writeOffline("Bonjour Clara");
  storage.setItem("lesson:m01-l1", JSON.stringify(unsentProgress));
  const { outbox, onSent } = open();
  await settle();
  expect(outbox.getState()).toEqual({
    unsent: true,
    items: expect.arrayContaining([
      { lesson: "m01-l3", step: "w1", notice: "unreachable", conflict: false },
      { lesson: "m01-l1", step: null, notice: "unreachable", conflict: false },
    ]),
  });
  down = null;
  window.dispatchEvent(new Event("online"));
  await settle(2_000);
  expect(outbox.getState()).toEqual({ unsent: false, items: [] });
  expect(saves).toEqual([["m01-l1", { run: 1, step: 4, answers: ANSWERS, done: false }]]);
  expect(texts["m01-l3 w1"].text).toBe("Bonjour Clara");
  expect(onSent).toHaveBeenCalled();
  // It isn't sent a second time, and nothing else on the device is lost.
  expect(JSON.parse(storage.getItem("lesson:m01-l1")!)).toEqual({ ...unsentProgress, unsaved: false });
});

test("what the open page sends itself is left to it, but still counts as unsent", async () => {
  await writeOffline("Bonjour");
  storage.setItem("lesson:m01-l3", JSON.stringify(unsentProgress));
  down = null;
  const { outbox } = open({ lesson: "m01-l3", step: "w1" });
  await settle(5_000);
  expect(saves).toEqual([]);
  expect(outbox.getState()).toEqual({ unsent: true, items: [] });
  // The learner goes on to the next step.
  outbox.look({ lesson: "m01-l3", step: "c2" });
  await settle();
  expect(texts["m01-l3 w1"].text).toBe("Bonjour");
  expect(outbox.getState().unsent).toBe(false);
});

test("the versions of the open step's text are left to the page too", async () => {
  await writeOffline("Bonjour encore", "m01-l3", "w1-v2");
  down = null;
  const { outbox } = open({ lesson: "m01-l3", step: "w1" });
  await settle(5_000);
  expect(outbox.getState()).toEqual({ unsent: true, items: [] });
  outbox.look({ lesson: "m01-l3", step: "c2" });
  await settle();
  expect(texts["m01-l3 w1-v2"].text).toBe("Bonjour encore");
});

test("a text that another device has changed too waits for the learner's choice", async () => {
  await writeOffline("From the laptop");
  down = null;
  texts["m01-l3 w1"] = { text: "From the phone", rev: 5, writer: "phone" };
  const { outbox } = open();
  await settle(60_000);
  expect(outbox.getState()).toEqual({ unsent: true, items: [{ lesson: "m01-l3", step: "w1", notice: null, conflict: true }] });
  expect(texts["m01-l3 w1"].text).toBe("From the phone");
});

test("a lesson that is locked by now is asked once, and stays on the device", async () => {
  storage.setItem("lesson:m02-l1", JSON.stringify(unsentProgress));
  storage.setItem("lesson:m01-l1", JSON.stringify(unsentProgress));
  const asked: string[] = [];
  const outbox = createOutbox({
    storage,
    review,
    api: (lesson) => ({
      ...api(lesson),
      save: async (input) => {
        asked.push(lesson);
        if (lesson === "m02-l1") throw new ApiError("locked");
        return api(lesson).save(input);
      },
    }),
  });
  outbox.start();
  boxes.push(outbox);
  await settle(120_000);
  expect(asked.sort()).toEqual(["m01-l1", "m02-l1"]);
  expect(outbox.getState()).toEqual({ unsent: false, items: [{ lesson: "m02-l1", step: null, notice: "locked", conflict: false }] });
  expect(storage.keys()).toContain("lesson:m02-l1");
});

test("an answer given in another tab while its lesson is on its way is not taken as sent", async () => {
  storage.setItem("lesson:m01-l1", JSON.stringify(unsentProgress));
  let first = true;
  const outbox = createOutbox({
    storage,
    review,
    api: (lesson) => ({
      ...api(lesson),
      async save(input) {
        if (first) storage.setItem("lesson:m01-l1", JSON.stringify({ ...unsentProgress, step: 5 }));
        first = false;
        return api(lesson).save(input);
      },
    }),
  });
  outbox.start();
  boxes.push(outbox);
  await settle();
  expect(saves.map(([, { step }]) => step)).toEqual([4, 5]);
  expect(outbox.getState().unsent).toBe(false);
});

const KNOWN = { remembered: true, day: "2026-03-01", due: "2026-02-27" };

test("answers of a review are kept on the device until the server has them", async () => {
  down = new ApiError("unreachable");
  const { outbox, onSent } = open();
  storage.setItem("review:a", JSON.stringify(KNOWN));
  storage.setItem("review:b", JSON.stringify({ ...KNOWN, remembered: false }));
  outbox.look();
  await settle();
  expect(outbox.getState().unsent).toBe(true);
  expect(outbox.getState().items.find(({ notice }) => notice)).toEqual({ lesson: null, step: null, notice: "unreachable", conflict: false });
  // The page is left, and another one of the course is opened later.
  outbox.stop();
  expect(storage.keys().sort()).toEqual(["review:a", "review:b"]);
  expect(onSent).not.toHaveBeenCalled();
  down = null;
  const later = open();
  await settle();
  expect(reviews.sort()).toEqual([["a", KNOWN], ["b", { ...KNOWN, remembered: false }]]);
  expect(later.outbox.getState()).toEqual({ unsent: false, items: [] });
  expect(storage.keys()).toEqual([]);
  expect(later.onSent).toHaveBeenCalledTimes(1);
});

test("an answer to a phrase that is gone is let go, and one that can't be read too", async () => {
  storage.setItem("review:gone", JSON.stringify(KNOWN));
  storage.setItem("review:broken", "{");
  storage.setItem("review:c", JSON.stringify(KNOWN));
  const { outbox } = open();
  await settle();
  expect(reviews).toEqual([["c", KNOWN]]);
  expect(outbox.getState()).toEqual({ unsent: false, items: [] });
});

test("an answer whose reply was lost is sent again as it was, for the day the phrase was due", async () => {
  storage.setItem("review:a", JSON.stringify(KNOWN));
  const sent: object[] = [];
  const first = createOutbox({
    storage, api,
    async review(_card, answer) {
      sent.push(answer);
      throw new ApiError("unreachable");
    },
  });
  first.start();
  await settle();
  first.stop();
  open();
  await settle();
  expect([sent, reviews]).toEqual([[KNOWN], [["a", KNOWN]]]);
});

test("an answer counts as given only for the day its phrase was due", () => {
  const card = { id: "a", due: KNOWN.due };
  expect(isAnswered(storage, card)).toBe(false);
  storage.setItem("review:a", JSON.stringify(KNOWN));
  expect(isAnswered(storage, card)).toBe(true);
  expect(isAnswered(storage, { ...card, due: "2026-03-04" })).toBe(false);
});

test("without a connection one request is enough to know it", async () => {
  for (const card of ["a", "b", "c"]) storage.setItem(`review:${card}`, JSON.stringify(KNOWN));
  const asked: string[] = [];
  const outbox = createOutbox({
    storage, api,
    async review(card) {
      asked.push(card);
      throw new ApiError("unreachable");
    },
  });
  outbox.start();
  boxes.push(outbox);
  await settle();
  expect(asked).toHaveLength(1);
});

test("a text that another tab goes on typing is sent too, once that tab has paused", async () => {
  await writeOffline("Bonjour");
  down = null;
  // The first save takes a while, and the learner types on in the other tab meanwhile.
  let arrive = () => {};
  const sent: string[] = [];
  const outbox = createOutbox({
    storage,
    review,
    api: (lesson) => ({
      ...api(lesson),
      async saveDraft(step, input) {
        sent.push(input.body);
        if (sent.length === 1) await new Promise<void>((resolve) => (arrive = resolve));
        return api(lesson).saveDraft(step, input);
      },
    }),
  });
  outbox.start();
  boxes.push(outbox);
  await settle();
  const type = (text: string) => {
    const stored = JSON.parse(storage.getItem("work:m01-l3:w1")!);
    storage.setItem("work:m01-l3:w1", JSON.stringify({ ...stored, text, rev: stored.rev + 1 }));
    outbox.look(); // what a storage event does
  };
  for (const text of ["Bonjour C", "Bonjour Cl", "Bonjour Clara"]) type(text);
  arrive();
  await settle(1_000);
  expect(texts["m01-l3 w1"].text).toBe("Bonjour Clara");
  expect(sent).toEqual(["Bonjour", "Bonjour Clara"]);
  expect(outbox.getState()).toEqual({ unsent: false, items: [] });
});

test("looking again and again sends nothing before its time, but something new goes at once", async () => {
  storage.setItem("lesson:m01-l1", JSON.stringify(unsentProgress));
  const asked: string[] = [];
  const outbox = createOutbox({
    storage,
    review,
    api: (lesson) => ({
      ...api(lesson),
      async save() {
        asked.push(lesson);
        throw new ApiError("server");
      },
    }),
  });
  outbox.start();
  boxes.push(outbox);
  await settle();
  // As many changes to a text on the page.
  for (let i = 0; i < 50; i++) {
    outbox.look();
    await settle(10);
  }
  expect(asked).toEqual(["m01-l1"]);
  await settle(500);
  expect(asked).toEqual(["m01-l1", "m01-l1"]);
  storage.setItem("lesson:m01-l2", JSON.stringify(unsentProgress));
  outbox.look();
  await settle();
  expect(asked).toContain("m01-l2");
});

test("work of a lesson that is locked or gone can be read, and let go for good", async () => {
  await writeOffline("Mon texte", "m02-l1", "w1");
  await writeOffline("Un pas qui n'existe plus", "m01-l2", "w9");
  await writeOffline("Encore ouvert", "m01-l3", "w1");
  storage.setItem("lesson:m02-l1", JSON.stringify(unsentProgress));
  storage.setItem("lesson:m99-l1", JSON.stringify(unsentProgress));
  down = null;
  const refuse = (lesson: string) => {
    if (lesson === "m02-l1") throw new ApiError("locked");
    if (lesson === "m99-l1") throw new ApiError("missing");
    if (lesson === "m01-l2") throw new ApiError("rejected");
    throw new ApiError("unreachable");
  };
  const asked: string[] = [];
  const refusing = (lesson: string) => ({
    ...api(lesson),
    save: async () => (asked.push(lesson), refuse(lesson)),
    saveDraft: async () => (asked.push(lesson), refuse(lesson)),
  });
  const outbox = createOutbox({ storage, review, api: refusing });
  outbox.start();
  boxes.push(outbox);
  await settle();
  const listed = outbox.lost();
  expect(listed.map(({ lesson, step, text }) => [lesson, step, text]).sort()).toEqual([
    ["m01-l2", "w9", "Un pas qui n'existe plus"],
    ["m02-l1", null, null],
    ["m02-l1", "w1", "Mon texte"],
    ["m99-l1", null, null],
  ]);
  const before = asked.length;
  expect(outbox.letGo(listed)).toBe(true);
  await settle();
  expect(asked).toHaveLength(before);
  expect(outbox.lost()).toEqual([]);
  // What can still be sent is left alone.
  expect(outbox.getState().items).toEqual([{ lesson: "m01-l3", step: "w1", notice: "unreachable", conflict: false }]);
  expect(storage.keys().filter((key) => key !== "device")).toEqual(["work:m01-l3:w1"]);
});

test("what can never be saved doesn't make other lessons unsaved", async () => {
  storage.setItem("lesson:m02-l1", JSON.stringify(unsentProgress));
  const outbox = createOutbox({ storage, review, api: (lesson) => ({ ...api(lesson), save: async () => { throw new ApiError("locked"); } }) });
  outbox.start();
  boxes.push(outbox);
  await settle();
  expect(outbox.getState()).toMatchObject({ unsent: false, items: [{ lesson: "m02-l1", notice: "locked" }] });
});

test.each(["unreachable", "signed-out", "other-account"] as const)("%s holds back all that waits, however often the page looks", async (reason) => {
  for (const lesson of ["m01-l1", "m01-l2"]) storage.setItem(`lesson:${lesson}`, JSON.stringify(unsentProgress));
  for (const card of ["a", "b"]) storage.setItem(`review:${card}`, JSON.stringify(KNOWN));
  let asked = 0;
  const refuse = async () => {
    asked++;
    // The answer takes a while, and the page looks meanwhile too.
    await new Promise((resolve) => setTimeout(resolve, 100));
    throw new ApiError(reason);
  };
  const outbox = createOutbox({ storage, review: refuse, api: (lesson) => ({ ...api(lesson), save: refuse }) });
  outbox.start();
  boxes.push(outbox);
  for (let i = 0; i < 50; i++) {
    outbox.look();
    await settle(10);
  }
  expect(asked).toBe(1);
});

test("only what was listed is let go: what came later, or has changed since, stays and is listed next", async () => {
  await writeOffline("Lu", "m02-l1", "w1");
  await writeOffline("Première version", "m02-l2", "w1");
  storage.setItem("lesson:m02-l1", JSON.stringify(unsentProgress));
  down = new ApiError("locked");
  const { outbox } = open();
  await settle();
  const listed = outbox.lost();
  expect(listed).toHaveLength(3);
  // Meanwhile another tab changes one text and the answers, and leaves a text that is refused too.
  const stored = JSON.parse(storage.getItem("work:m02-l2:w1")!);
  storage.setItem("work:m02-l2:w1", JSON.stringify({ ...stored, text: "Deuxième version", rev: stored.rev + 1 }));
  storage.setItem("lesson:m02-l1", JSON.stringify({ ...unsentProgress, step: 5 }));
  storage.setItem("work:m02-l3:w1", JSON.stringify({ ...stored, text: "Jamais vu" }));
  outbox.look();
  await settle(2_000);
  expect(outbox.letGo(listed)).toBe(false);
  expect(storage.getItem("work:m02-l1:w1")).toBeNull();
  expect(outbox.lost().map(({ lesson, step, text }) => [lesson, step, text]).sort()).toEqual([
    ["m02-l1", null, null],
    ["m02-l2", "w1", "Deuxième version"],
    ["m02-l3", "w1", "Jamais vu"],
  ]);
  expect(outbox.letGo(outbox.lost())).toBe(true);
  expect(storage.keys().filter((key) => key !== "device")).toEqual([]);
});

test("a page is behind when this device has seen the server take more than the page knows", () => {
  const known = shownOf(new Map([["m01-l1", { run: 2, step: 4, answers: ANSWERS, runMarked: null } as unknown as Progress]]))["m01-l1"];
  const holds = (changes: object) => storage.setItem("lesson:m01-l1", JSON.stringify({ ...unsentProgress, unsaved: false, run: 2, ...changes }));
  const behind = (shown: Parameters<typeof isBehind>[1]) => isBehind(storage, shown);
  expect(behind({})).toBe(false);
  holds({});
  expect(behind({ "m01-l1": known })).toBe(false);
  expect(behind({})).toBe(true);
  for (const more of [{ step: 5 }, { done: true }, { run: 3, step: 0 }, { answers: { ...ANSWERS, c2: { right: true, tries: 1 } } }]) {
    holds(more);
    expect(behind({ "m01-l1": known })).toBe(true);
    // Not sent yet: the page asks again once it is.
    holds({ ...more, unsaved: true });
    expect(behind({ "m01-l1": known })).toBe(false);
  }
  // A skipped task was done since.
  const skipped = shownOf(new Map([["m01-l1", { run: 2, step: 4, answers: { w1: { right: false, tries: 1 } }, runMarked: null } as unknown as Progress]]));
  holds({ answers: { w1: { right: true, tries: 2 } } });
  expect(behind(skipped)).toBe(true);
  // Another device is further on.
  holds({ run: 1, step: 9, done: true });
  expect(behind({ "m01-l1": known })).toBe(false);
  // Opened, and nothing done in it.
  holds({ run: 1, step: 0, answers: {} });
  expect(behind({})).toBe(false);
});
