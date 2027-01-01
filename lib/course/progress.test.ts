// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Step } from "@/content/course/steps";
import { call } from "@/lib/attempts/database";
import { atOnce, givePremium, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getLessonProgress, getProgress, getWork, getWorks, restartLesson, saveStep, saveWork, type Answers } from "./progress";

/** Changes the lessons' steps, as an edited file does. */
const edit = vi.hoisted(() => ({ steps: undefined as ((steps: Step[]) => Step[]) | undefined }));
vi.mock("./content", async (original) => {
  const loaded = (await original<typeof import("./content")>()).loadCourse((await import("./test-course")).testBundle);
  const getLesson: typeof loaded.getLesson = (id) => {
    const lesson = loaded.getLesson(id);
    return lesson && { ...lesson, steps: edit.steps?.(lesson.steps) ?? lesson.steps };
  };
  return { ...loaded, getLesson };
});

const db = createAdminClient();
const NOW = new Date("2026-03-01T22:00:00.000Z");
const LATER = new Date("2026-03-02T22:00:00.000Z");
const DAY = "2026-03-01";
const LESSON = "m01-l1";
const FIRST_TRY = { right: true, tries: 1 };

let a: string;
let b: string;
beforeEach(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
// Everything they stored goes with them.
afterEach(async () => {
  edit.steps = undefined;
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});

const save = (step: number, answers: Answers = {}, done = false, day = DAY, now = NOW) =>
  saveStep(a, LESSON, { run: 1, step, answers, done }, day, now);
const rowOf = (table: string) => `${table} where user_id = '${a}'`;
/** The first `right` marked steps right first time, the other ones wrong. */
const scored = (ids: string[], right: number): Answers =>
  Object.fromEntries(ids.map((id, i) => [id, { right: i < right, tries: 1 }]));
async function cards(userId = a) {
  const { data } = await db.from("review_cards").select("card_id, fr, en, due, stage").eq("user_id", userId).order("fr").throwOnError();
  return data;
}

test("a writing or speaking task is kept as done or skipped, outside the result", async () => {
  const skipped = { right: false, tries: 1 };
  expect((await save(3, { w1: skipped, s1: skipped, e1: skipped })).answers).toEqual({ w1: skipped, s1: skipped });
  const later = { right: true, tries: 2 };
  expect(await save(11, { w1: later, c1: FIRST_TRY }, true)).toMatchObject({ answers: { w1: later, s1: skipped }, firstRight: 1, marked: 7 });
});

test("progress is kept per learner and per lesson", async () => {
  expect(await getProgress(a)).toEqual(new Map());
  const saved = await save(3, { c1: FIRST_TRY });
  expect(saved).toEqual({
    run: 1, step: 3, answers: { c1: FIRST_TRY }, runFirstRight: null, runMarked: null, firstRight: null, marked: null, doneAt: null,
  });
  await saveStep(a, "m01-check", { run: 1, step: 1, answers: {}, done: false }, DAY, NOW);
  const all = await getProgress(a);
  expect([...all.keys()].sort()).toEqual(["m01-check", LESSON]);
  expect(all.get(LESSON)).toEqual(saved);
  expect(await getProgress(b)).toEqual(new Map());
});

test("answers are merged, and an older step doesn't move progress back", async () => {
  await save(5, { c1: FIRST_TRY, g1: { right: true, tries: 2 } });
  expect(await save(2, { o1: { right: false, tries: 1 } })).toMatchObject({
    step: 5,
    answers: { c1: FIRST_TRY, g1: { right: true, tries: 2 }, o1: { right: false, tries: 1 } },
  });
});

test.each([
  ["right first time, then wrong", FIRST_TRY, { right: false, tries: 3 }, FIRST_TRY],
  ["right first time, then right later", FIRST_TRY, { right: true, tries: 2 }, FIRST_TRY],
  ["right in the end, then an old wrong try", { right: true, tries: 3 }, { right: false, tries: 2 }, { right: true, tries: 3 }],
  ["wrong, then wrong again", { right: false, tries: 1 }, { right: false, tries: 2 }, { right: false, tries: 2 }],
])("%s: the better answer stays, whichever arrives first", async (_, one, other, best) => {
  await save(1, { c1: one, g1: other });
  expect((await save(1, { c1: other, g1: one })).answers).toEqual({ c1: best, g1: best });
});

test("two devices saving at the same moment lose nothing", async () => {
  await save(1);
  await atOnce(rowOf("lesson_progress"), "save_lesson", [() => save(4, { c1: FIRST_TRY }), () => save(3, { g1: FIRST_TRY }), () => save(2, { o1: FIRST_TRY })]);
  expect((await getProgress(a)).get(LESSON)).toMatchObject({ step: 4, answers: { c1: FIRST_TRY, g1: FIRST_TRY, o1: FIRST_TRY } });
});

test("answers to steps that the lesson doesn't have or mark are left out, and the step stays inside the lesson", async () => {
  const answers = { c1: FIRST_TRY, gone: FIRST_TRY, e1: FIRST_TRY };
  expect(await save(40, answers)).toMatchObject({ step: 11, answers: { c1: FIRST_TRY } });
  expect(Object.keys((await getProgress(a)).get(LESSON)!.answers)).toEqual(["c1"]);
});

test("finishing counts the marked steps right first time and adds the phrases for tomorrow", async () => {
  await save(10, { c1: FIRST_TRY, g1: { right: true, tries: 2 } });
  expect(await cards()).toEqual([]);
  expect(await save(11, { o1: FIRST_TRY, m1: { right: false, tries: 1 } }, true)).toMatchObject({
    step: 11, runFirstRight: 2, runMarked: 7, firstRight: 2, marked: 7, doneAt: NOW.toISOString(),
  });
  const added = await cards();
  expect(added.map(({ fr }) => fr)).toEqual(["Cinq", "Deux", "Quatre", "Six", "Trois", "Un"]);
  expect(added.at(-1)).toEqual({ card_id: expect.stringMatching(/^[0-9a-f]{32}$/), fr: "Un", en: "1", due: "2026-03-02", stage: 0 });
  expect(await cards(b)).toEqual([]);
});

test("finishing again keeps the date and the cards as they are, and a better answer counts", async () => {
  await save(11, { c1: { right: true, tries: 2 } }, true);
  await db.from("review_cards").update({ due: "2026-04-01", stage: 3 }).eq("user_id", a).eq("fr", "Un").throwOnError();
  await db.from("review_cards").delete().eq("user_id", a).eq("fr", "Six").throwOnError();
  const before = await cards();
  expect(await save(11, { c1: FIRST_TRY }, true, "2026-03-02", LATER)).toMatchObject({ firstRight: 1, doneAt: NOW.toISOString() });
  expect(await cards()).toEqual(before);
});

test("an answer that arrives after the lesson was finished still counts", async () => {
  await save(11, {}, true);
  expect(await save(4, { c1: FIRST_TRY })).toMatchObject({ step: 11, firstRight: 1, marked: 7, doneAt: NOW.toISOString() });
});

test("two devices finishing at the same moment finish once", async () => {
  await save(1);
  const [one, other] = await atOnce(rowOf("lesson_progress"), "save_lesson", [() => save(11, {}, true), () => save(11, {}, true, "2026-03-02", LATER)]);
  expect(one.doneAt).toBe(other.doneAt);
  const added = await cards();
  expect(added).toHaveLength(6);
  expect(new Set(added.map(({ due }) => due)).size).toBe(1);
});

test("a save that meets a restart lands in its own run, or nowhere", async () => {
  await save(11, { c1: { right: true, tries: 2 } }, true);
  // Another device still holds a better answer from the run that is over, while this one starts the next.
  const [saved, restarted] = await atOnce(rowOf("lesson_progress"), "_lesson", [
    () => save(11, { g1: FIRST_TRY }, true),
    () => restartLesson(a, LESSON, 1, LATER),
  ]);
  expect(restarted).toMatchObject({ run: 2, step: 0, answers: {} });
  const now = (await getProgress(a)).get(LESSON)!;
  expect(now).toMatchObject({ run: 2, step: 0, answers: {}, runFirstRight: null, marked: 7, doneAt: NOW.toISOString() });
  // Whichever came first, that device hears the truth: its answer counted in run 1, or run 2 goes on without it.
  if (saved.run === 1) expect([saved.answers.g1, now.firstRight]).toEqual([FIRST_TRY, 1]);
  else expect([saved, now.firstRight]).toEqual([now, 0]);
});

test("a phrase that two lessons share is one card, and keeps its schedule", async () => {
  await givePremium(a);
  await save(11, {}, true);
  await db.from("review_cards").update({ due: "2026-04-01", stage: 3 }).eq("user_id", a).throwOnError();
  const before = await cards();
  await saveStep(a, "m02-l1", { run: 1, step: 11, answers: {}, done: true }, DAY, NOW);
  expect(await cards()).toEqual(before);
});

test("nothing is saved in a lesson the learner can't open", async () => {
  for (const [lesson, code] of [["m02-l1", "LOCKED"], ["m02-l2", "NOT_FOUND"], ["m99-l1", "NOT_FOUND"]]) {
    await expect(saveStep(a, lesson, { run: 1, step: 11, answers: {}, done: true }, DAY, NOW)).rejects.toThrow(code);
    await expect(saveWork(a, lesson, "w1", from(LAPTOP, "Salut", 1), NOW)).rejects.toThrow(code);
    await expect(restartLesson(a, lesson, 1, NOW)).rejects.toThrow(code);
    expect(await getWork(a, lesson, "w1")).toBeNull();
  }
  expect(await getProgress(a)).toEqual(new Map());
  expect(await cards()).toEqual([]);
});

const steps = ["c1", "g1", "o1", "m1", "d1", "l1", "r1"];
const extra = (id: string): Step => ({ id, type: "gap", prompt: "Complete it.", sentence: "Je ___ là.", answers: ["suis"], why: "x" });

test.each<[string, (steps: Step[]) => Step[]]>([
  ["added", (all) => [...all, extra("new1"), extra("new2")]],
  ["removed", (all) => all.filter(({ id }) => id !== "c1")],
  ["renamed", (all) => all.map((step) => (step.id === "c1" ? { ...step, id: "c1-new" } : step))],
])("a step %s after the lesson was done takes nothing away from the result", async (_, change) => {
  const before = await save(11, scored(steps, 5), true);
  expect(before).toMatchObject({ firstRight: 5, marked: 7 });
  edit.steps = change;
  for (const done of [false, true]) {
    const after = await save(11, scored(steps, 5), done, DAY, LATER);
    expect(after).toMatchObject({ firstRight: 5, marked: 7, runFirstRight: 5, runMarked: 7, doneAt: NOW.toISOString() });
  }
});

test("a new run starts empty at the first step and keeps the date and the best result", async () => {
  await save(11, scored(steps, 4), true);
  expect(await restartLesson(a, LESSON, 1, LATER)).toEqual({
    run: 2, step: 0, answers: {}, runFirstRight: null, runMarked: null, firstRight: 4, marked: 7, doneAt: NOW.toISOString(),
  });
  // While the run goes on it has no result of its own.
  const half = await saveStep(a, LESSON, { run: 2, step: 5, answers: scored(steps, 5), done: false }, DAY, LATER);
  expect(half).toMatchObject({ step: 5, runFirstRight: null, firstRight: 4 });
});

test("two runs under 70% don't add up to a pass; the best single run counts", async () => {
  const [firstHalf, secondHalf] = [steps.slice(0, 4), steps.slice(4)];
  await save(11, { ...scored(firstHalf, 4), ...scored(secondHalf, 0) }, true);
  await restartLesson(a, LESSON, 1, LATER);
  const second = { ...scored(firstHalf, 0), ...scored(secondHalf, 3) };
  expect(await saveStep(a, LESSON, { run: 2, step: 11, answers: second, done: true }, DAY, LATER)).toMatchObject({
    runFirstRight: 3, runMarked: 7, firstRight: 4, marked: 7,
  });
  await restartLesson(a, LESSON, 2, LATER);
  expect(await saveStep(a, LESSON, { run: 3, step: 11, answers: scored(steps, 6), done: true }, DAY, LATER)).toMatchObject({
    runFirstRight: 6, runMarked: 7, firstRight: 6, marked: 7, doneAt: NOW.toISOString(),
  });
});

test("the best run is the one with the best share, also when the lesson had another length", async () => {
  await save(11, scored(steps, 5), true);
  await restartLesson(a, LESSON, 1, LATER);
  edit.steps = (all) => all.filter(({ id }) => !["d1", "l1", "r1"].includes(id));
  const done = await saveStep(a, LESSON, { run: 2, step: 8, answers: scored(steps.slice(0, 4), 4), done: true }, DAY, LATER);
  expect(done).toMatchObject({ firstRight: 4, marked: 4 });
});

test("a device that is still in the run before changes nothing, and is told the run that goes on", async () => {
  await save(11, scored(steps, 4), true);
  await restartLesson(a, LESSON, 1, LATER);
  const now = await saveStep(a, LESSON, { run: 2, step: 2, answers: { c1: { right: false, tries: 1 } }, done: false }, DAY, LATER);
  expect(await save(11, scored(steps, 7), true, DAY, LATER)).toEqual(now);
  expect((await getProgress(a)).get(LESSON)).toEqual(now);
  await expect(saveStep(a, LESSON, { run: 3, step: 1, answers: {}, done: false }, DAY, LATER)).rejects.toThrow("INVALID");
  await expect(saveStep(a, "m01-check", { run: 2, step: 1, answers: {}, done: false }, DAY, LATER)).rejects.toThrow("INVALID");
  expect((await getProgress(a)).has("m01-check")).toBe(false);
});

test("starting again twice, even at the same moment, starts one run", async () => {
  await expect(restartLesson(a, LESSON, 1, NOW)).rejects.toThrow("NOT_FOUND");
  await save(11, {}, true);
  const runs = await atOnce(rowOf("lesson_progress"), "restart_lesson", [1, 2].map(() => () => restartLesson(a, LESSON, 1, LATER)));
  expect(runs.map(({ run }) => run)).toEqual([2, 2]);
  expect((await restartLesson(a, LESSON, 1, LATER)).run).toBe(2);
});

/** Two devices of one learner, and a text that one of them sends. */
const [LAPTOP, PHONE] = [randomUUID(), randomUUID()];
const from = (writer: string, body: string, rev: number, base = 0) => ({ body, rev, base, writer });
const kept = (writer: string, body: string, rev: number, conflict = false) => ({ body, rev, writer, conflict });
const saveText = (input: ReturnType<typeof from>) => saveWork(a, LESSON, "w1", input, NOW);

test("of one device's texts the last is kept, whichever arrives first", async () => {
  expect(await getWork(a, LESSON, "w1")).toBeNull();
  expect(await saveText(from(LAPTOP, "Salut Nora", 2))).toEqual(kept(LAPTOP, "Salut Nora", 2));
  expect(await saveText(from(LAPTOP, "Salut", 1))).toEqual(kept(LAPTOP, "Salut Nora", 2));
  expect(await saveText(from(LAPTOP, "Salut Nora", 2))).toEqual(kept(LAPTOP, "Salut Nora", 2));
  expect(await saveText(from(LAPTOP, "", 3))).toEqual(kept(LAPTOP, "", 3));
  expect(await getWork(a, LESSON, "w1")).toEqual({ body: "", rev: 3, writer: LAPTOP });
  expect(await getWork(b, LESSON, "w1")).toBeNull();
});

test("another device's text is never replaced unseen, however high the revision", async () => {
  await saveText(from(LAPTOP, "laptop", 3));
  for (const rev of [1, 3, 9]) expect(await saveText(from(PHONE, "phone", rev))).toEqual(kept(LAPTOP, "laptop", 3, true));
  // The learner has seen it and chooses the phone's text; then the laptop is the one that is behind.
  expect(await saveText(from(PHONE, "phone", 4, 3))).toEqual(kept(PHONE, "phone", 4));
  expect(await saveText(from(LAPTOP, "laptop again", 5, 3))).toEqual(kept(PHONE, "phone", 4, true));
});

test("of texts that two devices save at the same moment one is kept and the other is told", async () => {
  await saveText(from(LAPTOP, "one", 1));
  const results = await atOnce(rowOf("lesson_work"), "save_lesson_work", [
    () => saveText(from(LAPTOP, "laptop", 2, 1)),
    () => saveText(from(PHONE, "phone", 2, 1)),
  ]);
  expect(results.map(({ conflict }) => conflict).sort()).toEqual([false, true]);
  expect(results[0].body).toBe(results[1].body);
});

test("a text belongs to a writing step", async () => {
  for (const step of ["c1", "s1", "gone"]) {
    await expect(saveWork(a, LESSON, step, from(LAPTOP, "Salut", 1), NOW)).rejects.toThrow("INVALID");
  }
});

test("a later version of a text is kept beside the first, up to nine, and only of a writing step", async () => {
  await saveText(from(LAPTOP, "first", 1));
  await saveWork(a, LESSON, "w1-v2", from(LAPTOP, "second", 1), NOW);
  expect(await getWork(a, LESSON, "w1")).toMatchObject({ body: "first" });
  expect(await getWorks(a, LESSON)).toMatchObject({ w1: { body: "first" }, "w1-v2": { body: "second" } });
  expect(await getWork(b, LESSON, "w1-v2")).toBeNull();
  for (const step of ["w1-v1", "w1-v10", "w1-v2-v2", "c1-v2", "w1-r1-v2", "w1-r2", "w1-r2-v2"]) {
    await expect(saveWork(a, LESSON, step, from(LAPTOP, "Salut", 1), NOW)).rejects.toThrow("INVALID");
  }
});

test("a version written after a later sitting has its own name, once that sitting has begun", async () => {
  await save(11, {}, true);
  await saveWork(a, LESSON, "w1-v2", from(LAPTOP, "after the first", 1), NOW);
  await restartLesson(a, LESSON, 1, LATER);
  await saveWork(a, LESSON, "w1-r2-v2", from(PHONE, "after the second", 1), LATER);
  expect(await getWorks(a, LESSON)).toMatchObject({ "w1-v2": { body: "after the first" }, "w1-r2-v2": { body: "after the second" } });
  await expect(saveWork(a, LESSON, "w1-r3-v2", from(PHONE, "too early", 1), LATER)).rejects.toThrow("INVALID");
});

const INVALID_PARAMETER = "22023";
test.each<[string, unknown]>([
  ["no right", { tries: 1 }],
  ["right null", { right: null, tries: 1 }],
  ["right as text", { right: "true", tries: 1 }],
  ["no tries", { right: true }],
  ["0 tries", { right: true, tries: 0 }],
  ["half a try", { right: true, tries: 1.5 }],
  ["tries as text", { right: true, tries: "1" }],
  ["no object", true],
  ["a list", [{ right: true, tries: 1 }]],
])("the database refuses an answer with %s and stores nothing of that save", async (_, answer) => {
  await save(1, { g1: FIRST_TRY });
  await expect(save(4, { o1: FIRST_TRY, c1: answer } as Answers)).rejects.toThrow(INVALID_PARAMETER);
  expect((await getProgress(a)).get(LESSON)).toMatchObject({ step: 1, answers: { g1: FIRST_TRY } });
});

test("the database refuses a negative step, missing values and a revision that isn't newer than its base", async () => {
  const good = {
    p_user: a, p_lesson: LESSON, p_run: 1, p_step: 1, p_answers: {}, p_done: false, p_marked: ["c1"], p_phrases: [], p_today: DAY, p_now: NOW,
  };
  const bad = [{ p_step: -1 }, { p_run: 0 }, { p_answers: [] }, ...Object.keys(good).slice(2).map((name) => ({ [name]: null }))];
  for (const change of bad) {
    await expect(call("save_lesson", { ...good, ...change }), JSON.stringify(change)).rejects.toThrow(INVALID_PARAMETER);
  }
  expect(await getProgress(a)).toEqual(new Map());
  for (const [rev, base] of [[0, 0], [-1, -2], [2, 2], [2, 3], [1, -1]]) {
    await expect(saveText(from(LAPTOP, "Salut", rev, base))).rejects.toThrow(INVALID_PARAMETER);
  }
  expect(await getWork(a, LESSON, "w1")).toBeNull();
});

test("a paper of a mock exam is saved like a lesson: its result, its best one, no phrases, and only with premium", async () => {
  const ids = Array.from({ length: 39 }, (_, i) => `q${i + 1}`);
  const end = (run: number, right: number) => saveStep(a, "x01-listening", { run, step: 39, answers: scored(ids, right), done: true }, DAY, NOW);
  await expect(end(1, 20)).rejects.toMatchObject({ code: "LOCKED" });
  await givePremium(a);
  expect(await end(1, 20)).toMatchObject({ firstRight: 20, marked: 39, runMarked: 39 });
  expect(await cards()).toEqual([]);
  await restartLesson(a, "x01-listening", 1, LATER);
  expect(await end(2, 11)).toMatchObject({ run: 2, runFirstRight: 11, firstRight: 20 });
  // Nobody marks writing, so it has no result, only what was done.
  const done = { right: true, tries: 1 };
  expect(await saveStep(a, "x01-writing", { run: 1, step: 3, answers: { w1: done }, done: true }, DAY, NOW)).toMatchObject({ answers: { w1: done }, marked: 0 });
  await saveWork(a, "x01-writing", "w1", { body: "Salut", rev: 1, base: 0, writer: randomUUID() });
  expect(await getWorks(a, "x01-writing")).toMatchObject({ w1: { body: "Salut", rev: 1 } });
  expect(await getWorks(b, "x01-writing")).toEqual({});
  expect(await getLessonProgress(a, "x01-writing")).toMatchObject({ step: 3 });
  expect(await getLessonProgress(b, "x01-writing")).toBeNull();
});

test("two sittings of one paper on two devices give the result of the first one to end, not of both together", async () => {
  await givePremium(a);
  const end = (answers: Answers) => saveStep(a, "x01-reading", { run: 1, step: 39, answers, done: true }, DAY, NOW);
  const [right, wrong] = [{ right: true, tries: 1 }, { right: false, tries: 1 }];
  const first = { q1: right, q2: wrong };
  expect(await end(first)).toMatchObject({ runFirstRight: 1, answers: first });
  expect(await end({ q1: wrong, q2: right, q3: right })).toMatchObject({ runFirstRight: 1, firstRight: 1, answers: first });
  // A new run is a new sitting.
  await restartLesson(a, "x01-reading", 1, LATER);
  expect(await saveStep(a, "x01-reading", { run: 2, step: 39, answers: { q1: right, q2: right }, done: true }, DAY, LATER)).toMatchObject({ runFirstRight: 2, firstRight: 2 });
});
