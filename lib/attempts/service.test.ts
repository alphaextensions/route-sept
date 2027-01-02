// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { saveSettings } from "@/lib/account/service";
import { content, getItem } from "@/lib/content";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  finishAttempt, getAttempt, listResults, markHeard, saveAnswers, scoreExpired, settleUnfinished, startAttempt,
} from "./service";
import { newUser, openSession } from "./test-session";
import type { AnswerInput, AttemptResult, AttemptView } from "./types";

const db = createAdminClient();
const START = new Date("2026-03-01T10:00:00.000Z");
/** A moment this many seconds after the start. A short listening test ends at 648. */
const at = (seconds: number) => new Date(START.getTime() + seconds * 1000);
const DEADLINE = 648;
const DAY = 24 * 60 * 60;

let a: string;
let b: string;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(async () => {
  await Promise.all([a, b].filter(Boolean).map((id) => db.auth.admin.deleteUser(id)));
});

const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
beforeEach(async () => {
  warned.mockClear();
  // The tests share two learners, who may start only so many tests a day.
  const { error } = await db.from("attempts").delete().in("user_id", [a, b]);
  if (error) throw error;
});

async function start(user = a): Promise<AttemptView> {
  return startAttempt(user, { id: randomUUID(), paper: "L", setKind: "short" }, START);
}
async function stored(id: string) {
  const { data, error } = await db.from("attempts").select("*, responses(*)").eq("id", id).single();
  if (error) throw error;
  return data;
}
type Position = 0 | 1 | 2 | 3;
/** Answers to every question, made 10 seconds after the start. */
async function answersTo(id: string, right: boolean, rev = 1): Promise<AnswerInput[]> {
  const { item_ids, option_order } = await stored(id);
  return item_ids.map((itemId: string) => {
    const position = option_order[itemId].indexOf(0);
    return { itemId, position: (right ? position : (position + 1) % 4) as Position, answeredAt: at(10).toISOString(), rev };
  });
}
const answer = (itemId: string, position: Position | null, seconds: number, rev = 1): AnswerInput => ({
  itemId,
  position,
  answeredAt: at(seconds).toISOString(),
  rev,
});
/** The saved position and revision of the first question. */
async function saved(id: string) {
  const { position, rev } = ((await getAttempt(a, id, at(30))) as AttemptView).questions[0];
  return { position, rev };
}
const chosen = (result: AttemptResult, itemId: string) => result.review.find((item) => item.id === itemId)!.chosen;

test("extra time from the account moves the deadline of the next test, and its result says so", async () => {
  const usual = await start();
  await saveSettings(a, { testDate: null, dailyMinutes: null, extraTime: 50 });
  try {
    expect(((await getAttempt(a, usual.id, at(30))) as AttemptView).deadlineAt).toBe(at(DEADLINE).toISOString());
    const view = await start();
    expect(view.deadlineAt).toBe(at(DEADLINE * 1.5).toISOString());
    for (const { id } of [usual, view]) await finishAttempt(a, id, await answersTo(id, true), at(60));
    expect(((await getAttempt(a, usual.id, at(70))) as AttemptResult).extraTime).toBeNull();
    expect(((await getAttempt(a, view.id, at(70))) as AttemptResult).extraTime).toBe(50);
  } finally {
    await saveSettings(a, { testDate: null, dailyMinutes: null, extraTime: null });
  }
});

test("a new attempt has the 12 questions, a server deadline and dealt options", async () => {
  const view = await start();
  expect(view).toMatchObject({ status: "running", paper: "L", setKind: "short", currentIndex: 0 });
  expect(view.serverNow).toBe(START.toISOString());
  expect(view.deadlineAt).toBe(at(DEADLINE).toISOString());
  expect(view.questions.map(({ id }) => id)).toEqual(content.listening.map(({ id }) => id).filter((id) => Number(id.slice(1)) <= 12));

  const { option_order, content_version, mode } = await stored(view.id);
  expect({ content_version, mode }).toEqual({ content_version: content.version, mode: "exam" });
  for (const question of view.questions) {
    const item = getItem("L", question.id)!;
    expect(question).toEqual({
      id: item.id,
      audio: `/audio/${item.id}.mp3`,
      question: item.question,
      options: option_order[item.id].map((original: number) => item.options[original]),
      text: null,
      heard: false,
      position: null,
      rev: 0,
    });
  }
});

test("a running attempt never contains answer data", async () => {
  const view = await start();
  await saveAnswers(a, view.id, await answersTo(view.id, true), 3, at(20));
  await markHeard(a, view.id, "l1", true);
  for (const json of [JSON.stringify(view), JSON.stringify(await getAttempt(a, view.id, at(30)))]) {
    for (const key of ["answer", "why", "script", "level", "optionOrder", "option_order", "correct", "choice"]) {
      expect(json).not.toContain(`"${key}"`);
    }
  }
});

test("starting twice with one id returns the same attempt", async () => {
  const input = { id: randomUUID(), paper: "L", setKind: "short" } as const;
  const [one, two] = await Promise.all([startAttempt(a, input, START), startAttempt(a, input, START)]);
  expect(two).toEqual(one);
  const later = await startAttempt(a, input, at(60));
  expect(later.questions).toEqual(one.questions);
  expect(later.deadlineAt).toBe(one.deadlineAt);
  expect(later.serverNow).toBe(at(60).toISOString());
});

test("starting again with the id of a finished attempt is refused", async () => {
  const { id } = await start();
  await finishAttempt(a, id, [], at(20));
  await expect(startAttempt(a, { id, paper: "L", setKind: "short" }, at(30))).rejects.toThrow("ALREADY_FINISHED");
});

test("answers, place and played recordings come back after a reload", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 2, 10, 4), answer("l2", 0, 12)], 2, at(20));
  await markHeard(a, id, "l3", false);
  await markHeard(a, id, "l3", false);
  const view = (await getAttempt(a, id, at(30))) as AttemptView;
  expect(view.currentIndex).toBe(2);
  expect(view.questions.slice(0, 4).map(({ position, rev, heard }) => [position, rev, heard])).toEqual([
    [2, 4, false],
    [0, 1, false],
    [null, 0, true],
    [null, 0, false],
  ]);
  expect((await stored(id)).heard).toEqual(["l3"]);
});

test("a late retry doesn't move the learner back", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [], 5, at(20));
  await saveAnswers(a, id, [], 4, at(21));
  expect(await getAttempt(a, id, at(30))).toMatchObject({ currentIndex: 5 });
});

test("a clock a few seconds fast: a repeat of the older answer doesn't replace the newer one", async () => {
  const { id } = await start();
  const older = answer("l1", 1, 23, 1); // made at 20
  const newer = answer("l1", 2, 24, 2); // made at 21
  await saveAnswers(a, id, [older], 0, at(20));
  await saveAnswers(a, id, [newer], 0, at(21));
  await saveAnswers(a, id, [older], 0, at(23));
  expect(await saved(id)).toEqual({ position: 2, rev: 2 });
});

test("a clock a few seconds fast: the older answer arriving only after the newer one is ignored", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 2, 24, 2)], 0, at(21));
  await saveAnswers(a, id, [answer("l1", 1, 23, 1)], 0, at(23));
  expect(await saved(id)).toEqual({ position: 2, rev: 2 });
});

test("a slow clock, or one set back between answers, doesn't lose the newer answer", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, -300, 1)], 0, at(20));
  await saveAnswers(a, id, [answer("l1", 2, -290, 2)], 0, at(30));
  expect(await saved(id)).toEqual({ position: 2, rev: 2 });
  await saveAnswers(a, id, [answer("l1", 3, -4000, 3)], 0, at(40));
  expect(await saved(id)).toEqual({ position: 3, rev: 3 });
});

test("an equal rev with another position changes nothing", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, 10, 3)], 0, at(20));
  const before = await stored(id);
  await saveAnswers(a, id, [answer("l1", 2, 15, 3)], 0, at(21));
  expect(await stored(id)).toEqual(before);
});

test("a higher rev can clear an answer", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, 10, 1)], 0, at(20));
  await saveAnswers(a, id, [answer("l1", null, 12, 2)], 0, at(21));
  expect(await saved(id)).toEqual({ position: null, rev: 2 });
  await saveAnswers(a, id, [answer("l1", 1, 10, 1)], 0, at(22));
  const result = await finishAttempt(a, id, [], at(30));
  expect(chosen(result, "l1")).toBeNull();
});

test("of two answers to one question in a request the higher rev wins, in either order", async () => {
  const pair = [answer("l1", 1, 10, 1), answer("l1", 2, 10, 2)];
  for (const answers of [pair, pair.toReversed()]) {
    const [one, two] = [await start(), await start()];
    await saveAnswers(a, one.id, answers, 0, at(20));
    expect(await saved(one.id)).toEqual({ position: 2, rev: 2 });
    expect(chosen(await finishAttempt(a, two.id, answers, at(20)), "l1")).toBe(2);
  }
});

test("of two answers to one question with the same rev in a request the first wins", async () => {
  const pair = [answer("l1", 1, 10), answer("l1", 2, 10)];
  for (const [first, second] of [pair, pair.toReversed()]) {
    const [one, two] = [await start(), await start()];
    // A full request, because the database sorts a long list differently from a short one.
    const answers = [...one.questions.slice(1).map(({ id }) => answer(id, 0, 10)), first, second];
    await saveAnswers(a, one.id, answers, 0, at(20));
    expect(await saved(one.id)).toEqual({ position: first.position, rev: 1 });
    expect(chosen(await finishAttempt(a, two.id, answers, at(20)), "l1")).toBe(first.position);
  }
});

test("sending the same answers again changes nothing", async () => {
  const { id } = await start();
  // The second one claims a time in the future.
  const answers = [answer("l1", 1, 12), answer("l2", 2, 500)];
  await saveAnswers(a, id, answers, 1, at(20));
  const before = await stored(id);
  await saveAnswers(a, id, answers, 1, at(30));
  await saveAnswers(a, id, answers, 1, at(600));
  expect(await stored(id)).toEqual(before);
});

test("answeredAt in the future is treated as the time received", async () => {
  const { id } = await start();
  // Received in time, so it counts although the clock says it was made after the deadline.
  await saveAnswers(a, id, [answer("l1", 1, DEADLINE + 400)], 0, at(20));
  expect(new Date((await stored(id)).responses[0].answered_at)).toEqual(at(20));
});

test("a dropped late answer doesn't change the stored rev or block a valid one", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, 10, 1)], 0, at(20));
  const tooLate = answer("l1", 3, DEADLINE + 1, 3);
  await saveAnswers(a, id, [tooLate], 0, at(DEADLINE + 5));
  expect(await saved(id)).toEqual({ position: 1, rev: 1 });
  // One made in time but delivered later still counts, even beside the late one.
  const inTime = answer("l1", 2, DEADLINE - 1, 2);
  await saveAnswers(a, id, [tooLate, inTime], 0, at(DEADLINE + 6));
  expect(await saved(id)).toEqual({ position: 2, rev: 2 });
});

test("an answer made before the deadline but received 5 minutes after it counts", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, DEADLINE)], 0, at(DEADLINE + 300));
  const result = await finishAttempt(a, id, [answer("l2", 2, DEADLINE - 1)], at(DEADLINE + 300));
  expect([chosen(result, "l1"), chosen(result, "l2")]).toEqual([1, 2]);
});

test("an answer made after the deadline is ignored", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, DEADLINE + 0.001)], 0, at(DEADLINE + 300));
  const result = await finishAttempt(a, id, [answer("l2", 2, DEADLINE + 1), answer("l3", 0, DEADLINE + 9000)], at(DEADLINE + 300));
  expect(result.review.map((item) => item.chosen)).toEqual(Array(12).fill(null));
});

test("an answer received more than 24 hours after the deadline is ignored, but finishing still works", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, 10)], 0, at(DEADLINE + DAY));
  await saveAnswers(a, id, [answer("l2", 1, 10)], 0, at(DEADLINE + DAY + 0.001));
  const result = await finishAttempt(a, id, [answer("l3", 1, 10)], at(DEADLINE + DAY + 1));
  expect([chosen(result, "l1"), chosen(result, "l2"), chosen(result, "l3")]).toEqual([1, null, null]);
});

test("reading an expired attempt doesn't close it", async () => {
  const { id } = await start();
  expect(await getAttempt(a, id, at(DEADLINE + 2 * DAY))).toMatchObject({ status: "running" });
  expect((await stored(id)).finished_at).toBeNull();
});

test("all right gives 12 of 12, points null, NCLC 10, with the review in displayed order", async () => {
  const { id, questions } = await start();
  const answers = await answersTo(id, true);
  const result = await finishAttempt(a, id, answers, at(60));
  const { review, extraTime, ...summary } = result;
  expect(extraTime).toBeNull();
  expect(summary).toEqual({
    status: "finished", id, paper: "L", setKind: "short", finishedAt: at(60).toISOString(),
    correct: 12, answered: 12, total: 12, asText: 0, points: null, nclc: 10,
  });
  review.forEach((reviewed, i) => {
    const item = getItem("L", questions[i].id)!;
    expect(reviewed).toMatchObject({ id: item.id, question: item.question, options: questions[i].options, why: item.why });
    expect(reviewed.text).toBeNull();
    expect(reviewed.chosen).toBe(answers[i].position);
    expect(reviewed.right).toBe(answers[i].position);
    expect(reviewed.options[reviewed.right]).toBe(item.options[0]);
  });
  expect(review[0].script).toBe(
    "Elle : Bonjour monsieur, vous désirez ?\nLui : Un café et un croissant, s'il vous plaît.\nElle : Ça fait quatre dollars cinquante.",
  );
  expect(await getAttempt(a, id)).toEqual(result);
});

test("blank questions are stored with a null choice and marked wrong", async () => {
  const { id } = await start();
  const [first] = await answersTo(id, true);
  const result = await finishAttempt(a, id, [first], at(60));
  expect(result).toMatchObject({ correct: 1, answered: 1, total: 12, nclc: null });
  expect(result.review.map((item) => item.chosen)).toEqual([first.position, ...Array(11).fill(null)]);
  const { responses } = await stored(id);
  expect(responses).toHaveLength(12);
  for (const response of responses) {
    const isFirst = response.item_id === first.itemId;
    expect(response).toMatchObject({ choice: isFirst ? 0 : null, correct: isFirst });
  }
});

test("finishing twice returns the first result", async () => {
  const { id } = await start();
  const one = await finishAttempt(a, id, await answersTo(id, true), at(60));
  const two = await finishAttempt(a, id, await answersTo(id, false, 2), at(70));
  expect(two).toEqual(one);
});

test("a finished attempt takes no answers and no played recordings", async () => {
  const { id } = await start();
  await finishAttempt(a, id, [], at(60));
  const before = await stored(id);
  await expect(saveAnswers(a, id, [answer("l1", 1, 10)], 3, at(61))).rejects.toThrow("ALREADY_FINISHED");
  await expect(markHeard(a, id, "l1", true)).rejects.toThrow("ALREADY_FINISHED");
  expect(await stored(id)).toEqual(before);
});

test("another user gets the same as for an id that doesn't exist", async () => {
  const { id } = await start();
  const input = { id, paper: "L", setKind: "short" } as const;
  await expect(startAttempt(b, input)).rejects.toThrow("NOT_FOUND"); // id belongs to a
  const before = await stored(id);
  for (const target of [id, randomUUID(), "not-a-uuid"]) {
    expect(await getAttempt(b, target)).toBeNull();
    await expect(saveAnswers(b, target, [answer("l1", 1, 10)], 1, at(20))).rejects.toThrow("NOT_FOUND");
    await expect(saveAnswers(b, target, [answer("nope", 1, 10)], 99, at(20))).rejects.toThrow("NOT_FOUND");
    await expect(markHeard(b, target, "l1", true)).rejects.toThrow("NOT_FOUND");
    await expect(markHeard(b, target, "nope", true)).rejects.toThrow("NOT_FOUND");
    await expect(finishAttempt(b, target, [], at(20))).rejects.toThrow("NOT_FOUND");
  }
  expect(await stored(id)).toEqual(before);
  await finishAttempt(a, id, [], at(60));
  expect(await getAttempt(b, id)).toBeNull();
  await expect(finishAttempt(b, id, [], at(70))).rejects.toThrow("NOT_FOUND");
});

test("an item or place outside the attempt is rejected, and nothing from that request is saved", async () => {
  const { id } = await start();
  const before = await stored(id);
  const answers = [answer("l1", 1, 10), answer("l13", 1, 10)];
  await expect(saveAnswers(a, id, answers, 1, at(20))).rejects.toThrow("INVALID");
  await expect(saveAnswers(a, id, [answer("l1", 1, 10)], 12, at(20))).rejects.toThrow("INVALID");
  await expect(finishAttempt(a, id, answers, at(20))).rejects.toThrow("INVALID");
  await expect(markHeard(a, id, "l13", true)).rejects.toThrow("INVALID");
  expect(await stored(id)).toEqual(before);
});

test("script is returned only when failed is true", async () => {
  const { id } = await start();
  expect(await markHeard(a, id, "l1", false)).toEqual({});
  const failed = await markHeard(a, id, "l1", true);
  expect(failed.script).toContain("Bonjour monsieur");
  // A retry after a lost response gets it again.
  expect(await markHeard(a, id, "l1", true)).toEqual(failed);
});

test("a playback failure is logged with the attempt and the item, and nothing else is", async () => {
  const { id } = await start();
  await markHeard(a, id, "l1", false);
  await expect(markHeard(a, id, "l13", true)).rejects.toThrow("INVALID");
  await expect(markHeard(b, id, "l1", true)).rejects.toThrow("NOT_FOUND");
  expect(warned).not.toHaveBeenCalled();
  await markHeard(a, id, "l1", true);
  expect(warned.mock.calls).toEqual([["Recording failed to play:", id, "l1"]]);
});

test.each([[0, null], [5, null], [6, 5], [12, 10]] as const)("with %i of 12 answered, all right, the level is %s, here and in the list", async (answered, nclc) => {
  const { id } = await start();
  const result = await finishAttempt(a, id, (await answersTo(id, true)).slice(0, answered), at(60));
  expect(result).toMatchObject({ correct: answered, answered, total: 12, nclc });
  expect((await listResults(a)).results).toMatchObject([{ id, correct: answered, answered, nclc }]);
  expect((await stored(id)).nclc).toBe(nclc);
});

test("all wrong gives the lowest level, all blank none", async () => {
  const [wrong, blank] = [await start(), await start()];
  expect(await finishAttempt(a, wrong.id, await answersTo(wrong.id, false), at(60))).toMatchObject({ correct: 0, answered: 12, nclc: 3 });
  expect(await finishAttempt(a, blank.id, [], at(60))).toMatchObject({ correct: 0, answered: 0, nclc: null });
});

test("a recording whose text was handed out leaves no level, whatever is reported or left out later", async () => {
  const { id } = await start();
  await markHeard(a, id, "l1", false);
  await markHeard(a, id, "l2", true);
  await markHeard(a, id, "l2", true);
  await markHeard(a, id, "l2", false);
  const result = await finishAttempt(a, id, await answersTo(id, true), at(60));
  expect(result).toMatchObject({ correct: 12, answered: 12, asText: 1, nclc: null });
  expect(result.review.filter(({ asText }) => asText).map((item) => item.id)).toEqual(["l2"]);
  expect(await getAttempt(a, id)).toEqual(result);
  expect((await listResults(a)).results).toMatchObject([{ id, asText: 1, nclc: null }]);
  expect((await stored(id)).nclc).toBeNull();
});

test("a level that isn't given isn't stored either, however late the test is scored", async () => {
  const [waiting, old] = [await start(), await start()];
  for (const { id } of [waiting, old]) await saveAnswers(a, id, (await answersTo(id, true)).slice(0, 2), 2, at(20));
  await scoreExpired(a, waiting.id, at(DEADLINE + 1));
  expect(await settleUnfinished(a, at(DEADLINE + DAY + 1))).toEqual([]);
  const heard = await start();
  await saveAnswers(a, heard.id, await answersTo(heard.id, true), 11, at(20));
  await markHeard(a, heard.id, "l1", true);
  await scoreExpired(a, heard.id, at(DEADLINE + 1));
  for (const { id } of [waiting, old, heard]) {
    const { finished_at, nclc } = await stored(id);
    expect(finished_at).not.toBeNull();
    expect(nclc).toBeNull();
  }
});

test("a text handed out after the level was worked out still leaves none", async () => {
  const { id } = await start();
  await markHeard(a, id, "l1", true);
  await db.rpc("finish_attempt", { p_user: a, p_attempt: id, p_answers: [], p_now: at(60).toISOString(), p_scored: {}, p_nclc: 10 }).throwOnError();
  expect(await stored(id)).toMatchObject({ finished_at: expect.any(String), nclc: null });
});

test("a row from before, with a level that isn't given any more, is shown without it", async () => {
  const { id } = await start();
  await finishAttempt(a, id, [], at(60));
  await db.from("attempts").update({ nclc: 3 }).eq("id", id).throwOnError();
  expect(await getAttempt(a, id)).toMatchObject({ nclc: null });
  expect((await listResults(a)).results).toMatchObject([{ id, nclc: null }]);
});

test("failures that come only with the finish count, once each, and not for a question of another test", async () => {
  const { id, questions } = await start();
  await expect(finishAttempt(a, id, [], at(60), ["l13"])).rejects.toThrow("INVALID");
  await markHeard(a, id, "l1", true);
  const all = questions.map((question) => question.id);
  const answers = await answersTo(id, true);
  expect(await finishAttempt(a, id, answers, at(60), [...all, "l2"])).toMatchObject({ correct: 12, asText: 12, nclc: null });
});

test("a sitting heard in full keeps its level, and a failure told after the finish changes nothing", async () => {
  const { id, questions } = await start();
  for (const question of questions) await markHeard(a, id, question.id, false);
  const answers = await answersTo(id, true);
  const result = await finishAttempt(a, id, answers, at(60));
  expect(result).toMatchObject({ asText: 0, nclc: 10 });
  expect(await finishAttempt(a, id, answers, at(61), ["l1"])).toEqual(result);
});

test("the server as it was before text was recorded can still mark a recording as heard", async () => {
  const { id } = await start();
  const { data, error } = await db.rpc("mark_heard", { p_user: a, p_attempt: id, p_item: "l1" });
  expect([data, error]).toEqual(["ok", null]);
  expect(await stored(id)).toMatchObject({ heard: ["l1"], read_as_text: [] });
});

test("marking recordings at the same moment keeps them all", async () => {
  const { id, questions } = await start();
  await Promise.all(questions.map((question) => markHeard(a, id, question.id, false)));
  expect(((await getAttempt(a, id)) as AttemptView).questions.every(({ heard }) => heard)).toBe(true);
});

/** What the stored row, its answers and the result say must agree. */
async function expectConsistent(result: AttemptResult) {
  const row = await stored(result.id);
  expect(row.responses).toHaveLength(12);
  expect(row.responses.filter((response: { correct: boolean }) => response.correct)).toHaveLength(result.correct);
  expect(result.review.filter(({ chosen, right }) => chosen === right)).toHaveLength(result.correct);
  expect(row.nclc).toBe(result.nclc);
  expect(await getAttempt(a, result.id)).toEqual(result);
}

test("finishing twice at once gives one result", async () => {
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      const { id } = await start();
      const [right, wrong] = await Promise.all([answersTo(id, true, 1), answersTo(id, false, 2)]);
      const [one, two] = await Promise.all([finishAttempt(a, id, right, at(60)), finishAttempt(a, id, wrong, at(61))]);
      expect(two).toEqual(one);
      expect([[12, 10], [0, 3]]).toContainEqual([one.correct, one.nclc]);
      await expectConsistent(one);
    }),
  );
});

/** Another request holds the attempt, `work` is shown to wait for it, then the other one finishes first. */
async function duringFinish(id: string, work: () => Promise<unknown>) {
  const session = await openSession();
  try {
    await session.run(`begin; select 1 from attempts where id = '${id}' for update;`);
    const outcome = work().then(
      () => "accepted",
      (error: Error) => error.message,
    );
    await vi.waitUntil(
      // Inside a transaction the list of sessions is read once and kept, so ask for a fresh one each time.
      async () => (await session.run("select from pg_stat_clear_snapshot(); select count(*) from pg_stat_activity where pg_backend_pid() = any (pg_blocking_pids(pid));")) === "1",
      { timeout: 10_000 },
    );
    await session.run(`select finish_attempt('${a}', '${id}', '[]', '${at(60).toISOString()}', '{}', 3); commit;`);
    return await outcome;
  } finally {
    session.close();
  }
}

test("a save that waited for a finish is refused and changes nothing", async () => {
  const { id } = await start();
  expect(await duringFinish(id, () => saveAnswers(a, id, [answer("l1", 1, 10)], 5, at(60)))).toBe("ALREADY_FINISHED");
  const result = (await getAttempt(a, id)) as AttemptResult;
  expect(result.review.map((item) => item.chosen)).toEqual(Array(12).fill(null));
  expect(await stored(id)).toMatchObject({ current_index: 0, nclc: 3 });
});

test("marking a recording that waited for a finish is refused and changes nothing", async () => {
  const { id } = await start();
  expect(await duringFinish(id, () => markHeard(a, id, "l1", true))).toBe("ALREADY_FINISHED");
  expect((await stored(id)).heard).toEqual([]);
});

test("the database refuses to close on a score for other answers than those stored", async () => {
  const { id } = await start();
  const finish = async (scored: Record<string, number>) => {
    const { data, error } = await db.rpc("finish_attempt", {
      p_user: a, p_attempt: id, p_now: at(60).toISOString(), p_scored: scored, p_nclc: 10,
      p_answers: [{ item_id: "l1", choice: 2, answered_at: at(10).toISOString(), rev: 1 }],
    });
    if (error) throw error;
    return data;
  };
  expect(await finish({})).toEqual({ closed: false, choices: { l1: 2 } });
  expect((await stored(id)).finished_at).toBeNull();
  expect(await finish({ l1: 2 })).toEqual({ closed: true });
  expect((await stored(id)).finished_at).not.toBeNull();
});

test("results are listed newest first, without running attempts or other learners' results", async () => {
  const user = await newUser();
  try {
    expect(await listResults(user)).toEqual({ results: [], more: false });
    const [older, newer] = [await start(user), await start(user)];
    await start(user);
    await finishAttempt(user, newer.id, await answersTo(newer.id, true), at(200));
    const { review, extraTime, ...summary } = await finishAttempt(user, older.id, [], at(100));
    expect([review.length, extraTime]).toEqual([12, null]);
    const { results: list, more } = await listResults(user);
    expect(more).toBe(false);
    expect(list.map(({ id }) => id)).toEqual([newer.id, older.id]);
    expect(list[1]).toEqual(summary);
    expect(list[0]).toMatchObject({ correct: 12, total: 12, nclc: 10 });
  } finally {
    await db.auth.admin.deleteUser(user);
  }
});

/** Runs the test as a new learner, who is then removed. */
async function asNewUser(work: (user: string) => Promise<void>) {
  const user = await newUser();
  try {
    await work(user);
  } finally {
    await db.auth.admin.deleteUser(user);
  }
}

test("an unfinished attempt is running until its deadline, then waits 24 hours for the learner's device", () =>
  asNewUser(async (user) => {
    const { id } = await start(user);
    const times = { startedAt: START.toISOString(), deadlineAt: at(DEADLINE).toISOString(), scoredAfter: at(DEADLINE + DAY).toISOString() };
    expect(await settleUnfinished(user, at(DEADLINE))).toEqual([{ id, ...times, state: "running" }]);
    expect(await settleUnfinished(user, at(DEADLINE + 1))).toEqual([{ id, ...times, state: "waiting" }]);
    expect(await settleUnfinished(user, at(DEADLINE + DAY))).toEqual([{ id, ...times, state: "waiting" }]);
    expect((await stored(id)).finished_at).toBeNull();
  }));

test("after 24 hours it is scored with the saved answers, for this learner only", () =>
  asNewUser(async (user) => {
    const [{ id }, other] = [await start(user), await start(b)];
    const [first] = await answersTo(id, true);
    await saveAnswers(user, id, [first], 1, at(20));
    const late = at(DEADLINE + DAY + 1);
    const [one, two] = await Promise.all([settleUnfinished(user, late), settleUnfinished(user, late)]);
    expect([one, two]).toEqual([[], []]);
    // Dated by the end of the test, not by the visit that scored it.
    expect((await listResults(user)).results).toMatchObject([{ id, correct: 1, answered: 1, total: 12, nclc: null, finishedAt: at(DEADLINE).toISOString() }]);
    expect((await stored(other.id)).finished_at).toBeNull();
  }));

test("one attempt that can't be scored doesn't stop the others", () =>
  asNewUser(async (user) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const [broken, good] = [await start(user), await start(user)];
    const { error } = await db.from("attempts").update({ item_ids: ["gone"] }).eq("id", broken.id);
    expect(error).toBeNull();
    expect(await settleUnfinished(user, at(DEADLINE + DAY + 1))).toMatchObject([{ id: broken.id, state: "failed" }]);
    expect((await listResults(user)).results.map(({ id }) => id)).toEqual([good.id]);
    expect(logged.mock.calls).toEqual([["Attempt could not be scored:", broken.id, "ITEM_NOT_IN_CONTENT"]]);
    logged.mockRestore();
  }));

test("an expired attempt can be scored at once, and that is final", async () => {
  const { id } = await start();
  const answers = await answersTo(id, true, 2);
  await saveAnswers(a, id, [answers[0]], 1, at(20));
  await expect(scoreExpired(a, id, at(DEADLINE))).rejects.toThrow("INVALID");
  await expect(scoreExpired(b, id, at(DEADLINE + 1))).rejects.toThrow("NOT_FOUND");
  expect((await stored(id)).finished_at).toBeNull();
  await scoreExpired(a, id, at(DEADLINE + 1));
  const result = await getAttempt(a, id);
  expect(result).toMatchObject({ status: "finished", correct: 1 });
  await scoreExpired(a, id, at(DEADLINE + 2));
  // The device they used comes back with the rest: too late, but it gets the result.
  expect(await finishAttempt(a, id, answers, at(DEADLINE + 60))).toEqual(result);
});

/** Tests that ended one minute apart, oldest first. */
async function addFinished(user: string, count: number): Promise<string[]> {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: randomUUID(), user_id: user, paper: "L", set_kind: "short", mode: "exam", content_version: content.version,
    item_ids: ["l1"], option_order: { l1: [0, 1, 2, 3] }, started_at: at(i * 60).toISOString(),
    deadline_at: at(i * 60 + DEADLINE).toISOString(), finished_at: at(i * 60 + 30).toISOString(), nclc: 5,
  }));
  const { error } = await db.from("attempts").insert(rows);
  if (error) throw error;
  return rows.map(({ id }) => id);
}

test("results come 20 to a page, each once, and say whether there are older ones", () =>
  asNewUser(async (user) => {
    const newestFirst = (await addFinished(user, 45)).reverse();
    const pages = await Promise.all([1, 2, 3, 4].map((page) => listResults(user, page)));
    expect(pages.map(({ results }) => results.length)).toEqual([20, 20, 5, 0]);
    expect(pages.map(({ more }) => more)).toEqual([true, true, false, false]);
    expect(pages.flatMap(({ results }) => results.map(({ id }) => id))).toEqual(newestFirst);
  }));

test("a full last page says that nothing is older", () =>
  asNewUser(async (user) => {
    await addFinished(user, 20);
    expect(await listResults(user)).toMatchObject({ results: { length: 20 }, more: false });
  }));

test("a learner can start 20 tests in 24 hours, even when they are all asked for at once", () =>
  asNewUser(async (user) => {
    const ids = Array.from({ length: 30 }, () => randomUUID());
    const begin = (id: string, now = START) => startAttempt(user, { id, paper: "L", setKind: "short" }, now);
    const outcomes = await Promise.allSettled(ids.map((id) => begin(id)));
    const started = ids.filter((_, i) => outcomes[i].status === "fulfilled");
    expect(started).toHaveLength(20);
    for (const outcome of outcomes) if (outcome.status === "rejected") expect(outcome.reason.code).toBe("TOO_MANY_TESTS");

    // A repeat of one that began is no new start, and other learners aren't held back.
    expect(await begin(started[0])).toMatchObject({ status: "running", id: started[0] });
    expect(await start(b)).toMatchObject({ status: "running" });
    await expect(begin(randomUUID(), at(DAY - 1))).rejects.toThrow("TOO_MANY_TESTS");
    expect(await begin(randomUUID(), at(DAY))).toMatchObject({ status: "running" });
  }));
