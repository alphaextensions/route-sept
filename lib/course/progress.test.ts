// Runs against the local Supabase: npm run test:db
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { givePremium, newUser, openSession } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProgress, getWork, saveStep, saveWork, type Answers } from "./progress";

vi.mock("./content", async (original) =>
  (await original<typeof import("./content")>()).loadCourse((await import("./test-course")).testBundle));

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
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});

const save = (step: number, answers: Answers = {}, done = false, day = DAY, now = NOW) =>
  saveStep(a, LESSON, { step, answers, done }, day, now);
async function cards(userId = a) {
  const { data } = await db.from("review_cards").select("card_id, fr, en, due, stage").eq("user_id", userId).order("fr").throwOnError();
  return data;
}

/** Runs these while another session holds a lock on the learner's row, and lets go once all of them wait for it. */
async function atOnce<T>(rowOf: string, requests: (() => Promise<T>)[]): Promise<T[]> {
  const session = await openSession();
  try {
    await session.run(`begin; select from ${rowOf} where user_id = '${a}' for update;`);
    const results = Promise.all(requests.map((request) => request()));
    await vi.waitUntil(
      async () =>
        (await session.run(
          "select from pg_stat_clear_snapshot(); select count(*) from pg_stat_activity where cardinality(pg_blocking_pids(pid)) > 0 and query like '%save_lesson%';",
        )) === String(requests.length),
      { timeout: 10_000 },
    );
    await session.run("commit;");
    return await results;
  } finally {
    session.close();
  }
}

test("progress is kept per learner and per lesson", async () => {
  expect(await getProgress(a)).toEqual(new Map());
  const saved = await save(3, { c1: FIRST_TRY });
  expect(saved).toEqual({ step: 3, answers: { c1: FIRST_TRY }, firstRight: null, marked: null, doneAt: null });
  await saveStep(a, "m01-check", { step: 1, answers: {}, done: false }, DAY, NOW);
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
  await atOnce("lesson_progress", [() => save(4, { c1: FIRST_TRY }), () => save(3, { g1: FIRST_TRY }), () => save(2, { o1: FIRST_TRY })]);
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
    step: 11, firstRight: 2, marked: 7, doneAt: NOW.toISOString(),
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
  const [one, other] = await atOnce("lesson_progress", [() => save(11, {}, true), () => save(11, {}, true, "2026-03-02", LATER)]);
  expect(one.doneAt).toBe(other.doneAt);
  const added = await cards();
  expect(added).toHaveLength(6);
  expect(new Set(added.map(({ due }) => due)).size).toBe(1);
});

test("a phrase that two lessons share is one card, and keeps its schedule", async () => {
  await givePremium(a);
  await save(11, {}, true);
  await db.from("review_cards").update({ due: "2026-04-01", stage: 3 }).eq("user_id", a).throwOnError();
  const before = await cards();
  await saveStep(a, "m02-l1", { step: 11, answers: {}, done: true }, DAY, NOW);
  expect(await cards()).toEqual(before);
});

test("nothing is saved in a lesson the learner can't open", async () => {
  for (const lesson of ["m02-l1", "m02-l2", "m99-l1"]) {
    await expect(saveStep(a, lesson, { step: 11, answers: {}, done: true }, DAY, NOW)).rejects.toThrow("NOT_FOUND");
    await expect(saveWork(a, lesson, "w1", "Salut", 1, NOW)).rejects.toThrow("NOT_FOUND");
    expect(await getWork(a, lesson, "w1")).toBeNull();
  }
  expect(await getProgress(a)).toEqual(new Map());
  expect(await cards()).toEqual([]);
});

test("the text with the highest revision is kept, and the learner gets the kept one back", async () => {
  expect(await getWork(a, LESSON, "w1")).toBeNull();
  expect(await saveWork(a, LESSON, "w1", "Salut Nora", 2, NOW)).toEqual({ body: "Salut Nora", rev: 2 });
  expect(await saveWork(a, LESSON, "w1", "Salut", 1, LATER)).toEqual({ body: "Salut Nora", rev: 2 });
  expect(await saveWork(a, LESSON, "w1", "Autre", 2, LATER)).toEqual({ body: "Salut Nora", rev: 2 });
  expect(await saveWork(a, LESSON, "w1", "", 3, LATER)).toEqual({ body: "", rev: 3 });
  expect(await getWork(a, LESSON, "w1")).toEqual({ body: "", rev: 3 });
  expect(await getWork(b, LESSON, "w1")).toBeNull();
});

test("of texts saved at the same moment the highest revision is kept", async () => {
  await saveWork(a, LESSON, "w1", "one", 1, NOW);
  await atOnce("lesson_work", [4, 2, 3].map((rev) => () => saveWork(a, LESSON, "w1", `rev ${rev}`, rev, NOW)));
  expect(await getWork(a, LESSON, "w1")).toEqual({ body: "rev 4", rev: 4 });
});

test("a text belongs to a writing step", async () => {
  for (const step of ["c1", "s1", "gone"]) await expect(saveWork(a, LESSON, step, "Salut", 1, NOW)).rejects.toThrow("INVALID");
});
