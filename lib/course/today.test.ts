// Runs against the local Supabase: npm run test:db
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { saveLeftOut, saveSettings } from "@/lib/account/service";
import { givePremium, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { answerCard, dueCards } from "./cards";
import { saveStep } from "./progress";
import { loadToday, type TodayData } from "./today";

vi.mock("./content", async (original) => {
  const { loadCourse } = await original<typeof import("./content")>();
  const { testBundle } = await import("./test-course");
  const { testLesson } = await import("@/content/course/test-lesson");
  // One lesson of the last module too, for the last two weeks.
  return loadCourse({ ...testBundle, lessons: { ...testBundle.lessons, "m12-l1": testLesson("m12-l1") } });
});

const db = createAdminClient();
// Noon in Greenwich, so the learner's day is the same almost everywhere.
const NOW = new Date("2026-03-01T12:00:00Z");
const [YESTERDAY, TODAY, TOMORROW] = ["2026-02-28", "2026-03-01", "2026-03-02"];

let a: string;
let b: string;
beforeEach(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterEach(async () => {
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});
/** The lessons of the learner's day. */
const lessonsOf = ({ plans }: TodayData, day = TODAY) => plans[day].lessons;
const finish = (userId: string, lessonId: string) =>
  saveStep(userId, lessonId, { run: 1, step: 1, answers: {}, done: true }, TODAY, NOW);

test("a new learner: the initial test first, the first lesson next, nothing due", async () => {
  const data = await loadToday(a, NOW);
  expect(data).toMatchObject({ test: "new", testFirst: true, testDate: null, dailyMinutes: null, finished: [] });
  expect(lessonsOf(data).map(({ id, state }) => [id, state])).toEqual([["m01-l1", "new"], ["m01-check", "new"]]);
  expect(Object.keys(data.plans)).toEqual([YESTERDAY, TODAY, TOMORROW]);
  expect(data.plans[TODAY]).toMatchObject({ reviews: 0, pace: "none", lessonsLeft: 2, lockedLeft: 2 });
});

test("after a lesson, its phrases are due on the learner's next day, whichever day the server has", async () => {
  await finish(a, "m01-l1");
  await finish(b, "m01-l1");
  const data = await loadToday(a, NOW);
  expect(data).toMatchObject({ test: "new", testFirst: false });
  expect(data.finished).toEqual([{ title: "How TCF Canada works", minutes: expect.any(Number), doneAt: NOW.toISOString() }]);
  const reviews = [YESTERDAY, TODAY, TOMORROW].map((day) => data.plans[day].reviews);
  expect(reviews[0]).toBe(0);
  expect(reviews[1]).toBe(0);
  expect(reviews[2]).toBeGreaterThan(0);
  expect(data.dueDays).toEqual([{ due: TOMORROW, count: reviews[2] }]);
});

test("a lesson that was begun comes first, with what is left of it", async () => {
  await saveStep(a, "m01-check", { run: 1, step: 2, answers: {}, done: false }, TODAY, NOW);
  const lessons = lessonsOf(await loadToday(a, NOW));
  expect(lessons.map(({ id, state }) => [id, state])).toEqual([["m01-check", "begun"], ["m01-l1", "new"]]);
  expect(lessons[0].minutes).toBeLessThan(15);
});

test("the pace follows the exam date and the learner's day", async () => {
  await givePremium(a);
  await saveSettings(a, { testDate: "2026-03-31", dailyMinutes: 15, extraTime: null });
  const data = await loadToday(a, NOW);
  expect(data).toMatchObject({ testDate: "2026-03-31", dailyMinutes: 15 });
  expect([YESTERDAY, TODAY, TOMORROW].map((day) => data.plans[day].daysLeft)).toEqual([31, 30, 29]);
  expect(data.plans[TODAY]).toMatchObject({ lessonsLeft: 4, lockedLeft: 0 });
});

test("what is left out comes last and out of the pace, and what was begun stays", async () => {
  await givePremium(a);
  await saveSettings(a, { testDate: "2026-06-30", dailyMinutes: 30, extraTime: null });
  await saveLeftOut(a, ["m01"]);
  const data = await loadToday(a, NOW);
  expect(lessonsOf(data).map(({ id }) => id)).toEqual(["m02-l1", "m12-l1"]);
  expect(data.plans[TODAY]).toMatchObject({ lessonsLeft: 2 });
  expect(data.modulesLeft.map(({ id, out }) => [id, out])).toContainEqual(["m01", true]);
  await saveStep(a, "m01-check", { run: 1, step: 2, answers: {}, done: false }, TODAY, NOW);
  expect(lessonsOf(await loadToday(a, NOW)).map(({ id }) => id)).toEqual(["m01-check", "m02-l1", "m12-l1"]);
  // Everything else is done, so it comes back.
  await finish(a, "m02-l1");
  await finish(a, "m12-l1");
  await finish(a, "m01-check");
  expect(lessonsOf(await loadToday(a, NOW)).map(({ id }) => id)).toEqual(["m01-l1", "m01-check"]);
});

test("the last two weeks begin on the learner's own day, not the server's", async () => {
  await givePremium(a);
  await saveSettings(a, { testDate: "2026-03-15", dailyMinutes: 30, extraTime: null });
  const first = async () => {
    const data = await loadToday(a, NOW);
    return [YESTERDAY, TODAY, TOMORROW].map((day) => lessonsOf(data, day)[0].id);
  };
  // 15 days left, 14 and 13.
  expect(await first()).toEqual(["m01-l1", "m12-l1", "m12-l1"]);
  // A last module that was left out before it was the last one stays in the plan.
  await saveLeftOut(a, ["m12"]);
  expect(await first()).toEqual(["m01-l1", "m12-l1", "m12-l1"]);
  expect((await loadToday(a, NOW)).plans[TODAY]).toMatchObject({ lessonsLeft: 4 });
  // The one mock exam is offered in the last two weeks too.
  const { plans } = await loadToday(a, NOW);
  expect([YESTERDAY, TODAY, TOMORROW].map((day) => plans[day].mock?.id)).toEqual([undefined, "x01", "x01"]);
});

test("the days on which phrases were answered are known", async () => {
  await finish(a, "m01-l1");
  expect((await loadToday(a, NOW)).answered).toEqual([]);
  const [card] = await dueCards(a, TOMORROW);
  await answerCard(a, card.id, { remembered: false, due: card.due, today: TOMORROW });
  expect((await loadToday(a, new Date())).answered).toHaveLength(1);
  expect((await loadToday(b, new Date())).answered).toEqual([]);
});

test("a free learner who has finished every open lesson has only locked ones left", async () => {
  await finish(a, "m01-l1");
  // Nothing right: the checkpoint is done but not passed, so it is still open to take again.
  await finish(a, "m01-check");
  expect(lessonsOf(await loadToday(a, NOW)).map(({ id, state }) => [id, state])).toEqual([["m01-check", "failed"]]);
  await db.from("lesson_progress").update({ first_right: 12, marked: 12 }).eq("user_id", a).eq("lesson_id", "m01-check").throwOnError();
  const data = await loadToday(a, NOW);
  expect(lessonsOf(data)).toEqual([]);
  expect(data.plans[TODAY]).toMatchObject({ next: null, lessonsLeft: 0, lockedLeft: 2 });
});

test("a checkpoint that wasn't passed is told apart, and skipped tasks wait", async () => {
  const answers = { ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`g${i + 1}`, { right: i < 7, tries: 1 }])) };
  await saveStep(a, "m01-check", { run: 1, step: 12, answers, done: true }, TODAY, NOW);
  await saveStep(a, "m01-l1", { run: 1, step: 11, answers: { w1: { right: false, tries: 1 } }, done: true }, TODAY, NOW);
  const { finished, skipped } = await loadToday(a, NOW);
  expect(finished.map(({ failed }) => failed)).toEqual([undefined, { firstRight: expect.any(Number), marked: 12 }]);
  expect(skipped).toEqual([{ id: "m01-l1", title: expect.any(String), count: 1 }]);
});

test("skipped tasks of a lesson that is locked by now are not offered", async () => {
  await givePremium(a);
  await saveStep(a, "m02-l1", { run: 1, step: 11, answers: { w1: { right: false, tries: 1 } }, done: true }, TODAY, NOW);
  expect((await loadToday(a, NOW)).skipped).toHaveLength(1);
  await db.from("entitlements").delete().eq("user_id", a).throwOnError();
  expect((await loadToday(a, NOW)).skipped).toEqual([]);
});
