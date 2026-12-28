// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { content, getItem } from "@/lib/content";
import { estimateShort } from "@/lib/exam/score";
import { createAdminClient } from "@/lib/supabase/admin";
import { finishAttempt, getAttempt, listResults, markHeard, saveAnswers, startAttempt } from "./service";
import type { AnswerInput, AttemptResult, AttemptView } from "./types";

const db = createAdminClient();
const START = new Date("2026-03-01T10:00:00.000Z");
/** A moment this many seconds after the start. A short listening test ends at 648. */
const at = (seconds: number) => new Date(START.getTime() + seconds * 1000);
const DEADLINE = 648;
const DAY = 24 * 60 * 60;

let a: string;
let b: string;
async function newUser(): Promise<string> {
  const { data, error } = await db.auth.admin.createUser({ email: `service-${randomUUID()}@example.test` });
  if (error) throw error;
  return data.user.id;
}
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(async () => {
  await Promise.all([a, b].filter(Boolean).map((id) => db.auth.admin.deleteUser(id)));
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
/** Answers to every question, each made 10 seconds after the start unless told otherwise. */
async function answersTo(id: string, right: boolean, seconds = 10): Promise<AnswerInput[]> {
  const { item_ids, option_order } = await stored(id);
  return item_ids.map((itemId: string) => {
    const position = option_order[itemId].indexOf(0);
    return { itemId, position: (right ? position : (position + 1) % 4) as Position, answeredAt: at(seconds).toISOString() };
  });
}
const answer = (itemId: string, position: Position | null, seconds: number): AnswerInput => ({
  itemId,
  position,
  answeredAt: at(seconds).toISOString(),
});
async function positionOf(id: string, itemId: string, now = at(20)) {
  const view = (await getAttempt(a, id, now)) as AttemptView;
  return view.questions.find((question) => question.id === itemId)!.position;
}
const chosen = (result: AttemptResult, itemId: string) => result.review.find((item) => item.id === itemId)!.chosen;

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
      heard: false,
      position: null,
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
  await saveAnswers(a, id, [answer("l1", 2, 10), answer("l2", 0, 12)], 2, at(20));
  await markHeard(a, id, "l3", false);
  await markHeard(a, id, "l3", false);
  const view = (await getAttempt(a, id, at(30))) as AttemptView;
  expect(view.currentIndex).toBe(2);
  expect(view.questions.slice(0, 4).map(({ position, heard }) => [position, heard])).toEqual([
    [2, false],
    [0, false],
    [null, true],
    [null, false],
  ]);
  expect((await stored(id)).heard).toEqual(["l3"]);
});

test("a late retry doesn't move the learner back", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [], 5, at(20));
  await saveAnswers(a, id, [], 4, at(21));
  expect(await getAttempt(a, id, at(30))).toMatchObject({ currentIndex: 5 });
});

test("the newest answer to a question wins, whatever order they arrive in", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, 12)], 0, at(20));
  await saveAnswers(a, id, [answer("l1", 3, 11)], 0, at(21));
  expect(await positionOf(id, "l1")).toBe(1);
  await saveAnswers(a, id, [answer("l1", 0, 13), answer("l1", 2, 15), answer("l1", 3, 14)], 0, at(22));
  expect(await positionOf(id, "l1")).toBe(2);
  await saveAnswers(a, id, [answer("l1", null, 16)], 0, at(23));
  expect(await positionOf(id, "l1")).toBeNull();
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
  await saveAnswers(a, id, [answer("l1", 1, 400)], 0, at(20));
  expect(new Date((await stored(id)).responses[0].answered_at)).toEqual(at(20));
  // So an answer really made later still replaces it.
  await saveAnswers(a, id, [answer("l1", 2, 25)], 0, at(26));
  expect(await positionOf(id, "l1")).toBe(2);
});

test("with a fast clock, a repeat of an older answer doesn't replace a newer one", async () => {
  const { id } = await start();
  await saveAnswers(a, id, [answer("l1", 1, 400)], 0, at(20));
  await saveAnswers(a, id, [answer("l1", 2, 405)], 0, at(25));
  await saveAnswers(a, id, [answer("l1", 1, 400)], 0, at(30));
  expect(await positionOf(id, "l1")).toBe(2);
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
  const { review, ...summary } = result;
  expect(summary).toEqual({
    status: "finished", id, paper: "L", setKind: "short", finishedAt: at(60).toISOString(),
    correct: 12, total: 12, points: null, nclc: 10,
  });
  review.forEach((reviewed, i) => {
    const item = getItem("L", questions[i].id)!;
    expect(reviewed).toMatchObject({ id: item.id, question: item.question, options: questions[i].options, why: item.why });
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
  expect(result).toMatchObject({ correct: 1, total: 12, nclc: 3 });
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
  const two = await finishAttempt(a, id, await answersTo(id, false, 61), at(70));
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
const ROUNDS = Array.from({ length: 25 });

test("finishing twice at once gives one result", async () => {
  await Promise.all(
    ROUNDS.map(async () => {
      const { id } = await start();
      const [right, wrong] = await Promise.all([answersTo(id, true, 10), answersTo(id, false, 11)]);
      const [one, two] = await Promise.all([finishAttempt(a, id, right, at(60)), finishAttempt(a, id, wrong, at(61))]);
      expect(two).toEqual(one);
      expect([[12, 10], [0, 3]]).toContainEqual([one.correct, one.nclc]);
      await expectConsistent(one);
    }),
  );
});

test("a save during a finish either counts in the result or is refused", async () => {
  await Promise.all(
    ROUNDS.map(async () => {
      const { id } = await start();
      const right = await answersTo(id, true);
      const save = (one: AnswerInput) =>
        saveAnswers(a, id, [one], 1, at(60)).then(
          () => one.itemId,
          (error: Error) => {
            expect(error.message).toBe("ALREADY_FINISHED");
            return null;
          },
        );
      // The finish goes out in the middle of one save per question.
      const before = right.slice(1, 6).map(save);
      const finish = finishAttempt(a, id, right.slice(0, 1), at(60));
      const after = right.slice(6).map(save);
      const [result, ...saved] = await Promise.all([finish, ...before, ...after]);

      const counted = result.review.filter(({ chosen }) => chosen !== null).map((item) => item.id);
      expect(counted).toEqual([right[0].itemId, ...saved.filter((itemId) => itemId !== null)]);
      expect(result.correct).toBe(counted.length);
      expect(result.nclc).toBe(
        estimateShort(result.review.map((item) => ({ level: getItem("L", item.id)!.level, correct: item.chosen !== null }))),
      );
      await expectConsistent(result);
    }),
  );
});

test("the database refuses to close on a score for other answers than those stored", async () => {
  const { id } = await start();
  const finish = async (scored: Record<string, number>) => {
    const { data, error } = await db.rpc("finish_attempt", {
      p_user: a, p_attempt: id, p_now: at(60).toISOString(), p_scored: scored, p_nclc: 10,
      p_answers: [{ item_id: "l1", choice: 2, answered_at: at(10).toISOString(), sent_at: at(10).toISOString() }],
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
    expect(await listResults(user)).toEqual([]);
    const [older, newer] = [await start(user), await start(user)];
    await start(user);
    await finishAttempt(user, newer.id, await answersTo(newer.id, true), at(200));
    const { review, ...summary } = await finishAttempt(user, older.id, [], at(100));
    expect(review).toHaveLength(12);
    const list = await listResults(user);
    expect(list.map(({ id }) => id)).toEqual([newer.id, older.id]);
    expect(list[1]).toEqual(summary);
    expect(list[0]).toMatchObject({ correct: 12, total: 12, nclc: 10 });
  } finally {
    await db.auth.admin.deleteUser(user);
  }
});
