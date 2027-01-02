// Runs against the local Supabase: npm run test:db
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { givePremium, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { shuffled } from "./answers";
import { getPaper } from "./content";
import { getLessonProgress, restartLesson, saveStep } from "./progress";
import { learnerSeed } from "./seed";
import { answerDrill, getMistakes, questionsOf } from "./weak-spots-store";

vi.mock("./content", async (original) =>
  (await original<typeof import("./content")>()).loadCourse((await import("./test-course")).testBundle));

const db = createAdminClient();
const ENDED = new Date("2026-03-01T17:00:00Z");
const [MONDAY, TUESDAY, WEDNESDAY] = [2, 3, 4].map((day) => new Date(`2026-03-0${day}T17:00:00Z`));
const PAPER = "x01-reading";
const wrong = { right: false, tries: 1 };
const right = { right: true, tries: 1 };

let a: string;
beforeEach(async () => {
  a = await newUser();
  await givePremium(a);
});
afterEach(async () => void (await db.auth.admin.deleteUser(a)));

const finish = (answers = { q1: wrong, q2: right, q30: wrong } as Record<string, typeof wrong>, run = 1, now = ENDED) =>
  saveStep(a, PAPER, { run, step: 39, answers, done: true }, "2026-03-01", now);
/** Where the right option stands, or a wrong one. */
async function positionOf(step: string, isRight: boolean) {
  const [question] = questionsOf(a, (await getMistakes(a)).filter((mistake) => mistake.step === step));
  const answer = getPaper(PAPER)!.steps.find(({ id }) => id === step) as { options: string[] };
  return question.options.findIndex((option) => (option === answer.options[0]) === isRight);
}
const answer = async (step: string, isRight: boolean, now: Date) => answerDrill(a, { paper: PAPER, step, position: await positionOf(step, isRight) }, now);
const marks = async () => Object.fromEntries((await getMistakes(a)).map(({ step, mark }) => [step, mark]));

test("the wrong answers of a finished paper are mistakes; right ones, blanks and a running paper are not", async () => {
  await saveStep(a, PAPER, { run: 1, step: 3, answers: { q1: wrong }, done: false }, "2026-03-01", ENDED);
  expect(await getMistakes(a)).toEqual([]);
  await finish();
  const mistakes = await getMistakes(a);
  expect(mistakes.map(({ step, place, third, skill, mark }) => [step, place, third, skill, mark])).toEqual([["q1", 0, 0, "reading", null], ["q30", 29, 2, "reading", null]]);
  expect(Date.parse(mistakes[0].at)).toBe(ENDED.getTime());
});

test("the browser gets a question without its answer", async () => {
  await finish();
  const questions = questionsOf(a, await getMistakes(a));
  expect(questions).toHaveLength(2);
  const step = getPaper(PAPER)!.steps[0] as { options: string[]; why: string };
  expect(questions[0].options.toSorted()).toEqual(step.options.toSorted());
  expect(Object.keys(questions[0]).sort()).toEqual(["from", "kind", "options", "paper", "question", "step", "text", "type"]);
});

test("right on two days clears a mistake, once however often it is sent, and the result of the paper stays", async () => {
  const before = await finish();
  expect(await answer("q1", true, MONDAY)).toMatchObject({ right: true, cleared: false, why: expect.any(String) });
  expect(await answer("q1", true, MONDAY)).toMatchObject({ right: true, cleared: false });
  expect(await marks()).toEqual({ q1: { day: "2026-03-02", right: 1 }, q30: null });
  expect(await answer("q1", true, TUESDAY)).toMatchObject({ cleared: true });
  expect(await getLessonProgress(a, PAPER)).toEqual(before);
  // The order of the mistakes is still that of their papers.
  expect((await getMistakes(a)).map(({ at }) => Date.parse(at))).toEqual([ENDED.getTime(), ENDED.getTime()]);
});

test("a wrong answer says which one is right, and starts the count again", async () => {
  await finish();
  await answer("q1", true, MONDAY);
  const rightPosition = await positionOf("q1", true);
  expect(await answer("q1", false, TUESDAY)).toMatchObject({ right: false, rightPosition, cleared: false });
  expect(await answer("q1", true, WEDNESDAY)).toMatchObject({ cleared: false });
});

test("two answers at the same moment are both kept", async () => {
  await finish();
  await Promise.all([answer("q1", true, MONDAY), answer("q30", true, MONDAY)]);
  expect(await marks()).toEqual({ q1: { day: "2026-03-02", right: 1 }, q30: { day: "2026-03-02", right: 1 } });
});

test("only own mistakes are marked, and only with premium", async () => {
  const send = (step: string, paper = PAPER) => answerDrill(a, { paper, step, position: 0 }, MONDAY);
  await expect(send("q1")).rejects.toMatchObject({ code: "NOT_FOUND" });
  await finish();
  for (const step of ["q2", "q3", "q99"]) await expect(send(step)).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(send("q1", "x01-listening")).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(send("w1", "x01-writing")).rejects.toMatchObject({ code: "NOT_FOUND" });
  await db.from("entitlements").delete().eq("user_id", a).throwOnError();
  await expect(send("q1")).rejects.toMatchObject({ code: "LOCKED" });
});

test("while a paper is taken again its mistakes stay to practise, and the new sitting takes their place when it ends", async () => {
  await finish();
  await answer("q1", true, MONDAY);
  const before = await getMistakes(a);
  const again = { run: 2, step: 0, answers: {}, runFirstRight: null, runMarked: null, firstRight: 1, marked: 39 };
  expect(await restartLesson(a, PAPER, 1, MONDAY)).toMatchObject(again);
  // Asked for again, it starts no third run, and loses nothing.
  expect(await restartLesson(a, PAPER, 1, MONDAY)).toMatchObject(again);
  expect(await getMistakes(a)).toEqual(before);
  expect(await answer("q1", true, TUESDAY)).toMatchObject({ cleared: true });
  // A sitting that is given up for another one leaves them alone too, and so does one under way.
  await restartLesson(a, PAPER, 2, TUESDAY);
  await saveStep(a, PAPER, { run: 3, step: 3, answers: { q7: wrong }, done: false }, "2026-03-03", TUESDAY);
  expect((await getLessonProgress(a, PAPER))!.answers).toEqual({ q7: wrong });
  expect(await marks()).toEqual({ q1: { day: "2026-03-03", right: 2 }, q30: null });
  const ended = await finish({ q1: wrong, q5: wrong }, 3, WEDNESDAY);
  expect(ended).toMatchObject({ answers: { q1: wrong, q5: wrong, q7: wrong }, runMarked: 39 });
  expect(await marks()).toEqual({ q1: null, q5: null, q7: null });
  expect(await answer("q5", true, WEDNESDAY)).toMatchObject({ right: true });
  expect(await marks()).toEqual({ q1: null, q5: { day: "2026-03-04", right: 1 }, q7: null });
});

test("the order of the options can't be worked out from what the browser knows", async () => {
  await finish(Object.fromEntries(Array.from({ length: 39 }, (_, i) => [`q${i + 1}`, wrong])));
  const questions = questionsOf(a, await getMistakes(a));
  const known = questions.map(({ step }) => shuffled((getPaper(PAPER)!.steps.find(({ id }) => id === step) as { options: string[] }).options, `${learnerSeed(a)} drill ${PAPER} ${step}`));
  expect(questions.map(({ options }) => options)).not.toEqual(known);
  // And it is the same every time.
  expect(questionsOf(a, await getMistakes(a))).toEqual(questions);
});

test("what was read as text in a listening paper is kept through the drills, and is gone in a new sitting", async () => {
  const paper = "x01-listening";
  const ended = await saveStep(a, paper, { run: 1, step: 39, answers: { q1: wrong, q2: right }, done: true, asText: ["q1", "q5", "w1"] }, "2026-03-01", ENDED);
  expect(ended).toMatchObject({ answers: { q1: wrong, q2: right }, asText: ["q1", "q5"], runFirstRight: 1, runMarked: 39 });
  // A later save of another device changes nothing.
  expect((await saveStep(a, paper, { run: 1, step: 39, answers: { q1: right }, done: true }, "2026-03-01", MONDAY)).asText).toEqual(["q1", "q5"]);
  const [mistake, ...others] = await getMistakes(a);
  expect([mistake.step, others]).toEqual(["q1", []]);
  await answerDrill(a, { paper, step: "q1", position: 0 }, MONDAY);
  expect(await getLessonProgress(a, paper)).toEqual(ended);
  const again = await restartLesson(a, paper, 1, TUESDAY);
  expect([again.answers, again.asText]).toEqual([{}, undefined]);
  // Only listening papers have recordings to read.
  expect((await finish({ q1: wrong })).asText).toBeUndefined();
  expect((await saveStep(a, PAPER, { run: 1, step: 39, answers: {}, done: true, asText: ["q1"] }, "2026-03-01", ENDED)).asText).toBeUndefined();
});
