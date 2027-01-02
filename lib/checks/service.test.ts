// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { finishAttempt, getAttempt, listResults, saveAnswers, settleUnfinished, startAttempt } from "@/lib/attempts/service";
import { newUser, openSession } from "@/lib/attempts/test-session";
import type { AnswerInput, AttemptResult, AttemptView } from "@/lib/attempts/types";
import { getItem } from "@/lib/content";
import type { Paper } from "@/lib/exam/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { beginCheck, finishSpeaking, getDraft, latestCheck, latestFinishedCheck, openDraft, saveDraft, submitWriting } from "./service";
import type { Check, SpeakingInput } from "./types";

const db = createAdminClient();
const START = new Date("2026-03-01T10:00:00.000Z");
/** A moment this many seconds after the start. */
const at = (seconds: number) => new Date(START.getTime() + seconds * 1000);
const DAY = 24 * 60 * 60;
const SPOKEN: SpeakingInput = { skipped: false, i3: { seconds: 32, pauses: 1 }, t1: null };

/** Two devices of one learner, and a text that one of them sends. */
const [LAPTOP, PHONE] = [randomUUID(), randomUUID()];
const NONE = { text: "", rev: 0, writer: null };
const from = (writer: string, body: string, rev: number, base = 0) => ({ body, rev, base, writer });

let a: string;
let b: string;
beforeEach(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
// Everything they stored goes with them.
afterEach(async () => {
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});

const partOf = (check: Check, paper: Paper) => (paper === "L" ? check.listening : check.reading).attemptId;
const start = (check: Check, paper: Paper, now = START) =>
  startAttempt(a, { id: partOf(check, paper), paper, setKind: "level" }, now);
/** Starts a level part and finishes it with this many right answers, this many wrong ones and the rest blank. */
async function doLevel(check: Check, paper: Paper, right = 0, wrong = 0, readAsText: string[] = []): Promise<AttemptResult> {
  const { id, questions } = await start(check, paper);
  const { data, error } = await db.from("attempts").select("option_order").eq("id", id).single();
  if (error) throw error;
  const answers = questions.slice(0, right + wrong).map(
    (question, i): AnswerInput => ({
      itemId: question.id,
      position: data.option_order[question.id].indexOf(i < right ? 0 : 1),
      answeredAt: at(10).toISOString(),
      rev: 1,
    }),
  );
  return finishAttempt(a, id, answers, at(60), readAsText);
}
/** A new test of learner a whose current part is this one. */
async function checkAt(part: "listening" | "reading" | "writing" | "speaking"): Promise<Check> {
  const check = await beginCheck(a, START);
  if (part !== "listening") await doLevel(check, "L");
  if (part === "writing" || part === "speaking") await doLevel(check, "R");
  if (part === "speaking") await submitWriting(a, check.id, "Salut Nora", at(700));
  return check;
}
async function rowsOf(table: "submissions" | "drafts" | "checks", user = a) {
  const { data, error } = await db.from(table).select().eq("user_id", user);
  if (error) throw error;
  return data;
}

/** Both requests reach the test's row, and only then may either go on. Returns "ok" or the error's code for each. */
async function atOnce(checkId: string, requests: (() => Promise<void>)[]): Promise<string[]> {
  const session = await openSession();
  try {
    await session.run(`begin; select from checks where id = '${checkId}' for update;`);
    const outcomes = requests.map((request) => request().then(() => "ok", (error: Error) => error.message));
    await vi.waitUntil(
      // Inside a transaction the list of sessions is read once and kept, so ask for a fresh one each time.
      async () =>
        (await session.run(
          "select from pg_stat_clear_snapshot(); select count(*) from pg_stat_activity where cardinality(pg_blocking_pids(pid)) > 0 and query like '%check%';",
        )) === String(requests.length),
      { timeout: 10_000 },
    );
    await session.run("commit;");
    return await Promise.all(outcomes);
  } finally {
    session.close();
  }
}

test("beginning twice, even at the same moment, gives one open test", async () => {
  const [one, ...others] = await Promise.all(Array.from({ length: 5 }, () => beginCheck(a)));
  for (const other of others) expect(other).toEqual(one);
  expect(await beginCheck(a)).toEqual(one);
  expect(await rowsOf("checks")).toHaveLength(1);
});

test("a new test is at listening, with nothing running", async () => {
  expect(await latestCheck(a)).toBeNull();
  const check = await beginCheck(a, START);
  expect(check).toEqual({
    id: expect.any(String),
    startedAt: START.toISOString(),
    finishedAt: null,
    current: "listening",
    running: false,
    outOfTime: false,
    listening: { attemptId: expect.any(String), right: null },
    reading: { attemptId: expect.any(String), right: null },
    scores: { listening: null, reading: null },
    writing: null,
    speaking: null,
  });
  expect(await latestCheck(a)).toEqual(check);
  expect(await latestFinishedCheck(a)).toBeNull();
});

test.each([[0, false], [2, false], [3, true], [6, true]])("with %i of 6 answered, a part can be compared with the other: %s", async (answered, compared) => {
  const check = await beginCheck(a, START);
  await doLevel(check, "L", answered);
  const { current, listening, scores } = (await latestCheck(a))!;
  expect(scores.listening).toEqual({ correct: answered, answered, total: 6, asText: 0 });
  expect(listening.right).toBe(compared ? answered : null);
  expect(current).toBe("reading");
});

test("all wrong is a score to compare, and a listening part with one text read is not; reading has no recordings", async () => {
  const check = await beginCheck(a, START);
  const { review } = await doLevel(check, "L", 6, 0, [(await start(check, "L")).questions[2].id]);
  expect(review.map(({ asText }) => asText)).toEqual([false, false, true, false, false, false]);
  await doLevel(check, "R", 0, 6, [(await start(check, "R")).questions[0].id]);
  const { current, listening, reading, scores } = (await latestCheck(a))!;
  expect([current, listening.right, reading.right]).toEqual(["writing", null, 0]);
  expect(scores).toEqual({
    listening: { correct: 6, answered: 6, total: 6, asText: 1 },
    reading: { correct: 0, answered: 6, total: 6, asText: 0 },
  });
});

test("the parts open in order: reading can't start before listening is finished", async () => {
  const check = await beginCheck(a, START);
  const now = async () => {
    const { current, running, scores } = (await latestCheck(a))!;
    return [current, running, scores.listening?.correct ?? null, scores.reading?.correct ?? null];
  };
  await expect(start(check, "R")).rejects.toThrow("INVALID");
  const { id, questions } = await start(check, "L");
  await expect(start(check, "R")).rejects.toThrow("INVALID");
  // How many are right so far isn't told while the part runs.
  await saveAnswers(a, id, [{ itemId: questions[0].id, position: 0, answeredAt: at(5).toISOString(), rev: 1 }], 0, at(5));
  expect(await now()).toEqual(["listening", true, null, null]);

  await finishAttempt(a, id, [], at(60));
  const right = ((await getAttempt(a, id)) as AttemptResult).correct;
  expect(await now()).toEqual(["reading", false, right, null]);
  await expect(start(check, "L")).rejects.toThrow("ALREADY_FINISHED");
  await start(check, "R");
  expect(await now()).toEqual(["reading", true, right, null]);
  await doLevel(check, "R", 4);
  expect(await now()).toEqual(["writing", false, right, 4]);
  await submitWriting(a, check.id, "Salut");
  expect(await now()).toEqual(["speaking", false, right, 4]);
  await finishSpeaking(a, check.id, { skipped: true });
  expect(await now()).toEqual([null, false, right, 4]);
});

test("a level attempt can only have the id its learner's open test gave it", async () => {
  const check = await checkAt("speaking");
  const { attemptId } = check.listening;
  await expect(startAttempt(b, { id: attemptId, paper: "L", setKind: "level" })).rejects.toThrow("NOT_FOUND");
  await finishSpeaking(a, check.id, { skipped: true });
  const next = await beginCheck(a);
  // Made up, from the test before, and the other paper's.
  for (const id of [randomUUID(), "not-a-uuid", attemptId, next.reading.attemptId]) {
    await expect(startAttempt(a, { id, paper: "L", setKind: "level" })).rejects.toThrow("NOT_FOUND");
  }
  await expect(startAttempt(b, { id: next.listening.attemptId, paper: "L", setKind: "level" })).rejects.toThrow("NOT_FOUND");
  expect(await start(next, "L")).toMatchObject({ status: "running", id: next.listening.attemptId });
});

test("a short test can't take an id that one of the learner's tests gave to a part", async () => {
  const first = await checkAt("speaking");
  await finishSpeaking(a, first.id, { skipped: true });
  const second = await beginCheck(a);
  for (const { listening, reading } of [first, second]) {
    for (const { attemptId } of [listening, reading]) {
      await expect(startAttempt(a, { id: attemptId, paper: "L", setKind: "short" })).rejects.toThrow("NOT_FOUND");
    }
  }
  expect(await latestCheck(a)).toEqual(second);
  const id = randomUUID();
  expect(await startAttempt(a, { id, paper: "L", setKind: "short" })).toMatchObject({ id, setKind: "short" });
});

test("the same attempt continues on a second device", async () => {
  const check = await beginCheck(a, START);
  const [one, two] = await Promise.all([start(check, "L"), start(check, "L")]);
  expect(two).toEqual(one);
  const later = await start(check, "L", at(30));
  expect(later.questions).toEqual(one.questions);
  expect([one.deadlineAt, later.deadlineAt]).toEqual(Array(2).fill(at(324).toISOString()));
});

test("a level attempt has 6 questions, no NCLC, and its reading texts, but no answer data", async () => {
  const check = await checkAt("reading");
  const { id } = await start(check, "R");
  const view = (await getAttempt(a, id, at(20))) as AttemptView;
  expect(view).toMatchObject({ paper: "R", setKind: "level", deadlineAt: at(552).toISOString() });
  expect(view.questions.map((question) => question.id)).toEqual(["r16", "r20", "r21", "r26", "r27", "r32"]);
  const texts = view.questions.map((question) => {
    const item = getItem("R", question.id)!;
    return "text" in item && item.text;
  });
  expect(view.questions.map(({ text }) => text)).toEqual(texts);
  for (const key of ["answer", "why", "script", "level", "option_order", "correct", "right", "choice"]) {
    expect(JSON.stringify(view)).not.toContain(`"${key}":`);
  }

  const result = await doLevel(check, "R", 5);
  expect(result).toMatchObject({ setKind: "level", correct: 5, total: 6, points: null, nclc: null });
  expect(result.review.map(({ text }) => text)).toEqual(texts);
  const listening = (await getAttempt(a, check.listening.attemptId)) as AttemptResult;
  expect(listening).toMatchObject({ total: 6, nclc: null });
  expect(listening.review.map(({ text }) => text)).toEqual(Array(6).fill(null));
});

test("submitting stores the text with its words, for its learner", async () => {
  const check = await checkAt("writing");
  await submitWriting(a, check.id, "Salut Nora !\n\nÀ bientôt", at(700));
  expect(await rowsOf("submissions")).toMatchObject([
    { paper: "W", task_id: "A1", body: "Salut Nora !\n\nÀ bientôt", word_count: 4 },
  ]);
  expect(new Date((await rowsOf("submissions"))[0].created_at)).toEqual(at(700));
});

test("submitting twice is ALREADY_FINISHED and keeps the first text", async () => {
  const check = await checkAt("writing");
  await submitWriting(a, check.id, "un");
  await expect(submitWriting(a, check.id, "deux")).rejects.toThrow("ALREADY_FINISHED");
  expect((await latestCheck(a))!.writing).toEqual({ text: "un" });
});

test("submitting twice at the same moment stores one text", async () => {
  const check = await checkAt("writing");
  const outcomes = await atOnce(check.id, ["un", "deux"].map((text) => () => submitWriting(a, check.id, text)));
  expect(outcomes.toSorted()).toEqual(["ALREADY_FINISHED", "ok"]);
  expect(await rowsOf("submissions")).toHaveLength(1);
  expect((await latestCheck(a))!.writing).toEqual({ text: ["un", "deux"][outcomes.indexOf("ok")] });
});

test("a draft is kept, and gone once the text is submitted or a new test begins", async () => {
  const check = await checkAt("writing");
  expect(await getDraft(a, check.id)).toEqual(NONE);
  expect(await saveDraft(a, check.id, from(LAPTOP, "Sal", 1))).toEqual({ text: "Sal", rev: 1, writer: LAPTOP });
  expect(await saveDraft(a, check.id, from(LAPTOP, "Salut", 3))).toEqual({ text: "Salut", rev: 3, writer: LAPTOP });
  expect(await getDraft(a, check.id)).toEqual({ text: "Salut", rev: 3, writer: LAPTOP });
  await beginCheck(a); // the open test, not a new one
  expect(await getDraft(a, check.id)).toEqual({ text: "Salut", rev: 3, writer: LAPTOP });

  await submitWriting(a, check.id, "Salut Nora");
  expect(await getDraft(a, check.id)).toEqual(NONE);
  expect(await rowsOf("drafts")).toEqual([]);

  // One left from an older test.
  const { error } = await db.from("drafts").insert([
    { user_id: a, task_id: "A1", body: "late" },
    { user_id: a, task_id: "A2", body: "another task" },
    { user_id: b, task_id: "A1", body: "another learner" },
  ]);
  expect(error).toBeNull();
  expect(await getDraft(a, check.id)).toEqual(NONE);
  await finishSpeaking(a, check.id, { skipped: true });
  await beginCheck(a);
  expect((await rowsOf("drafts")).map(({ body }) => body)).toEqual(["another task"]);
  expect((await rowsOf("drafts", b)).map(({ body }) => body)).toEqual(["another learner"]);
});

test("a draft that arrives late, or with a revision already used, changes nothing and tells the stored one", async () => {
  const check = await checkAt("writing");
  await saveDraft(a, check.id, from(LAPTOP, "Salut Nora", 5));
  const stored = { text: "Salut Nora", rev: 5, writer: LAPTOP };
  for (const [text, rev] of [["Salut", 4], ["Bonjour", 5]] as const) {
    for (const writer of [LAPTOP, PHONE]) expect(await saveDraft(a, check.id, from(writer, text, rev, 5))).toEqual(stored);
  }
  // Sent again because the first answer was lost.
  expect(await saveDraft(a, check.id, from(LAPTOP, "Salut Nora", 5))).toEqual(stored);
  expect(await getDraft(a, check.id)).toEqual(stored);
  // Going back to an earlier text is a change like any other.
  expect(await saveDraft(a, check.id, from(LAPTOP, "Salut", 6))).toEqual({ ...stored, text: "Salut", rev: 6 });
  expect(await getDraft(a, check.id)).toEqual({ ...stored, text: "Salut", rev: 6 });
});

test("a draft replaces another device's text only if that device's text was seen, however high its revision", async () => {
  const check = await checkAt("writing");
  await saveDraft(a, check.id, from(LAPTOP, "ordinateur", 2));
  const stored = { text: "ordinateur", rev: 2, writer: LAPTOP };
  for (const base of [0, 1]) expect(await saveDraft(a, check.id, from(PHONE, "téléphone", 90, base))).toEqual(stored);
  expect(await getDraft(a, check.id)).toEqual(stored);
  expect(await saveDraft(a, check.id, from(PHONE, "téléphone", 3, 2))).toEqual({ text: "téléphone", rev: 3, writer: PHONE });
});

test("two devices saving at the same moment: one text is kept, and the other is told which", async () => {
  const check = await checkAt("writing");
  const answers: unknown[] = [];
  const save = (writer: string) => async () => void answers.push(await saveDraft(a, check.id, from(writer, writer, 1)));
  expect(await atOnce(check.id, [save(LAPTOP), save(PHONE)])).toEqual(["ok", "ok"]);
  const stored = await getDraft(a, check.id);
  expect(answers).toEqual([stored, stored]);
});

test("the draft opens only while writing is the current part", async () => {
  const { id } = await checkAt("reading");
  await expect(openDraft(a, id)).rejects.toThrow("INVALID");
  await doLevel((await latestCheck(a))!, "R");
  expect(await openDraft(a, id)).toEqual(NONE);
  await saveDraft(a, id, from(LAPTOP, "Salut", 1));
  expect(await openDraft(a, id)).toEqual({ text: "Salut", rev: 1, writer: LAPTOP });
  await submitWriting(a, id, "Salut");
  await expect(openDraft(a, id)).rejects.toThrow("ALREADY_FINISHED");
});

test("a draft saved while the text is being submitted leaves no draft behind", async () => {
  for (const saveFirst of [true, false]) {
    const check = await checkAt("writing");
    const save = async () => void (await saveDraft(a, check.id, from(LAPTOP, "brouillon", 1)));
    const submit = () => submitWriting(a, check.id, "Salut");
    const outcomes = await atOnce(check.id, saveFirst ? [save, submit] : [submit, save]);
    expect(["ok", "ALREADY_FINISHED"]).toContain(outcomes[saveFirst ? 0 : 1]);
    expect(outcomes[saveFirst ? 1 : 0]).toBe("ok");
    expect(await rowsOf("drafts")).toEqual([]);
    await finishSpeaking(a, check.id, { skipped: true });
  }
});

test("a draft can't be saved, nor speaking finished, before its part or after it", async () => {
  const { id } = await checkAt("reading");
  await expect(saveDraft(a, id, from(LAPTOP, "x", 1))).rejects.toThrow("INVALID");
  await expect(submitWriting(a, id, "x")).rejects.toThrow("INVALID");
  await expect(finishSpeaking(a, id, SPOKEN)).rejects.toThrow("INVALID");
  await doLevel((await latestCheck(a))!, "R");
  await expect(finishSpeaking(a, id, SPOKEN)).rejects.toThrow("INVALID");
  await submitWriting(a, id, "Salut");
  await expect(saveDraft(a, id, from(LAPTOP, "x", 1))).rejects.toThrow("ALREADY_FINISHED");
  await finishSpeaking(a, id, SPOKEN);
  await expect(saveDraft(a, id, from(LAPTOP, "x", 1))).rejects.toThrow("ALREADY_FINISHED");
  await expect(submitWriting(a, id, "x")).rejects.toThrow("ALREADY_FINISHED");
  expect(await rowsOf("drafts")).toEqual([]);
});

test.each<SpeakingInput>([{ skipped: true }, SPOKEN])(
  "speaking finishes the test, skipped or not, and a second call is ALREADY_FINISHED and changes nothing: %j",
  async (input) => {
    const { id } = await checkAt("speaking");
    await finishSpeaking(a, id, input, at(900));
    const finished = await latestCheck(a);
    expect(finished).toMatchObject({ id, finishedAt: at(900).toISOString(), current: null, running: false });
    expect(finished!.speaking).toEqual(input);
    for (const again of [{ skipped: true }, SPOKEN] as const) {
      await expect(finishSpeaking(a, id, again, at(950))).rejects.toThrow("ALREADY_FINISHED");
    }
    expect(await latestCheck(a)).toEqual(finished);
  },
);

test("finishing speaking twice at the same moment keeps one", async () => {
  const { id } = await checkAt("speaking");
  const inputs: SpeakingInput[] = [{ skipped: true }, SPOKEN];
  const outcomes = await atOnce(id, inputs.map((input) => () => finishSpeaking(a, id, input)));
  expect(outcomes.toSorted()).toEqual(["ALREADY_FINISHED", "ok"]);
  expect((await latestCheck(a))!.speaking).toEqual(inputs[outcomes.indexOf("ok")]);
});

test("the latest test is the open one, else the last finished", async () => {
  const first = await checkAt("speaking");
  await finishSpeaking(a, first.id, { skipped: true }, at(900));
  const second = await checkAt("speaking");
  expect(second.id).not.toBe(first.id);
  expect((await latestCheck(a))!.id).toBe(second.id);
  expect((await latestFinishedCheck(a))!.id).toBe(first.id);
  await finishSpeaking(a, second.id, { skipped: true }, at(1900));
  expect((await latestCheck(a))!.id).toBe(second.id);
  expect((await latestFinishedCheck(a))!.id).toBe(second.id);
});

test("a running part says when its time is up, although nobody has closed it", async () => {
  const check = await beginCheck(a, START);
  expect(await latestCheck(a, at(400))).toMatchObject({ running: false, outOfTime: false });
  await start(check, "L"); // 324 seconds
  expect(await latestCheck(a, at(323))).toMatchObject({ current: "listening", running: true, outOfTime: false });
  expect(await latestCheck(a, at(325))).toMatchObject({ current: "listening", running: true, outOfTime: true });
  await finishAttempt(a, check.listening.attemptId, [], at(326));
  expect(await latestCheck(a, at(400))).toMatchObject({ current: "reading", running: false, outOfTime: false });
});

test("a finished test stays finished when its text is deleted", async () => {
  const { id } = await checkAt("speaking");
  await finishSpeaking(a, id, SPOKEN, at(900));
  const { error } = await db.from("submissions").delete().eq("user_id", a);
  expect(error).toBeNull();
  const finished = { id, current: null, finishedAt: at(900).toISOString(), writing: null, speaking: SPOKEN };
  expect(await latestCheck(a)).toMatchObject(finished);
  expect(await latestFinishedCheck(a)).toMatchObject(finished);
  await expect(openDraft(a, id)).rejects.toThrow("ALREADY_FINISHED");
  await expect(submitWriting(a, id, "x")).rejects.toThrow("ALREADY_FINISHED");
  expect((await beginCheck(a)).id).not.toBe(id);
});

test("another learner's test is NOT_FOUND for every function", async () => {
  const { id } = await checkAt("writing");
  await saveDraft(a, id, from(LAPTOP, "Salut", 1));
  const before = await latestCheck(a);
  for (const target of [id, randomUUID(), "not-a-uuid"]) {
    await expect(getDraft(b, target)).rejects.toThrow("NOT_FOUND");
    await expect(openDraft(b, target)).rejects.toThrow("NOT_FOUND");
    await expect(saveDraft(b, target, from(LAPTOP, "x", 1))).rejects.toThrow("NOT_FOUND");
    await expect(submitWriting(b, target, "x")).rejects.toThrow("NOT_FOUND");
    await expect(finishSpeaking(b, target, SPOKEN)).rejects.toThrow("NOT_FOUND");
  }
  expect(await latestCheck(b)).toBeNull();
  expect(await latestFinishedCheck(b)).toBeNull();
  expect(await latestCheck(a)).toEqual(before);
  expect(await getDraft(a, id)).toEqual({ text: "Salut", rev: 1, writer: LAPTOP });
  // The database functions check the learner themselves.
  const { data } = await db.rpc("submit_check_writing", {
    p_user: b, p_check: id, p_task: "A1", p_body: "x", p_words: 1, p_now: START.toISOString(),
  });
  expect(data).toBe("missing");
  const draft = await db.rpc("save_check_draft", {
    p_user: b, p_check: id, p_task: "A1", p_body: "x", p_rev: 9, p_base: 9, p_writer: LAPTOP, p_now: START.toISOString(),
  });
  expect(draft.data).toMatchObject({ outcome: "missing" });
  expect(await rowsOf("drafts", b)).toEqual([]);
});

test("level attempts are in neither listResults nor settleUnfinished", async () => {
  const check = await checkAt("reading");
  await start(check, "R");
  expect(await listResults(a)).toEqual({ results: [], more: false });
  expect(await settleUnfinished(a, at(60))).toEqual([]);
  expect(await settleUnfinished(a, at(2 * DAY))).toEqual([]);
  expect(await latestCheck(a)).toMatchObject({ current: "reading", running: true });
});
