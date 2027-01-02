// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test } from "vitest";
import { givePremium, newUser, openSession } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteAccount, exportData, exportedTables, getSettings, saveSettings } from "./service";

const db = createAdminClient();

let a: string;
let b: string;
beforeEach(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterEach(async () => {
  await Promise.all([a, b].map((id) => db.auth.admin.deleteUser(id)));
});

/** Gives the learner a row in every table, each with `mark` in its text. Returns the running attempt. */
async function fill(userId: string, mark: string): Promise<string> {
  const user_id = userId;
  const [finished, running, submission] = [randomUUID(), randomUUID(), randomUUID()];
  const attempt = {
    user_id, paper: "L", set_kind: "short", mode: "exam", content_version: 1, item_ids: ["l1"], option_order: { l1: [2, 0, 3, 1] },
  };
  const insert = (table: string, rows: object | object[]) => db.from(table).insert(rows).throwOnError();
  await insert("attempts", [
    { ...attempt, id: finished, finished_at: new Date().toISOString(), points: 400, nclc: 6 },
    { ...attempt, id: running, finished_at: null, points: null, nclc: null },
  ]);
  await insert("responses", [finished, running].map((attempt_id) => ({ attempt_id, item_id: "l1", choice: 0, correct: true })));
  await insert("submissions", { id: submission, user_id, paper: "W", task_id: "A1", body: `submission ${mark}`, word_count: 2 });
  await insert("feedback", { submission_id: submission, model: "m", prompt_version: "v1", result: { tip: `feedback ${mark}` } });
  await insert("checks", { user_id, submission_id: submission });
  await insert("drafts", { user_id, task_id: "A2", body: `draft ${mark}` });
  await insert("usage_daily", { user_id, kind: "speaking", used: 1 });
  await insert("official_results", { user_id, taken_on: "2026-01-15", listening: 458, reading: 453, writing: 10, speaking: 10 });
  await insert("lesson_progress", { user_id, lesson_id: "m01-l1", step: 3 });
  await insert("lesson_work", { user_id, lesson_id: "m01-l3", step_id: "w1", body: `text ${mark}`, rev: 1, writer: randomUUID() });
  await insert("review_cards", { user_id, card_id: "c1", fr: `carte ${mark}`, en: "card", due: "2026-03-02" });
  await insert("access_requests", { user_id, note: `request ${mark}` });
  await db.from("password_notes").upsert({ user_id }).throwOnError();
  await insert("problem_reports", { user_id, lesson_id: "m01-l1", step_id: "c1", note: `report ${mark}` });
  await insert("staff", { user_id });
  await insert("staff_used_forms", { user_id, request_id: randomUUID() });
  await givePremium(userId);
  return running;
}

/** Every table of ours that belongs to a learner, as the database itself lists them, and the column that says whose a row is. */
async function learnerTables(): Promise<[string, string][]> {
  const session = await openSession();
  try {
    const lines = await session.run(`select c.relname || ' ' || a.attname from pg_constraint f join pg_class c on c.oid = f.conrelid
      join pg_attribute a on a.attrelid = c.oid and a.attnum = f.conkey[1]
      where f.contype = 'f' and f.confrelid = 'auth.users'::regclass and c.relnamespace = 'public'::regnamespace order by 1;`);
    return lines.split("\n").map((line) => line.split(" ") as [string, string]);
  } finally {
    session.close();
  }
}
async function rowsOf(userId: string): Promise<Record<string, number>> {
  const counts: [string, number][] = [];
  for (const [table, owner] of await learnerTables()) {
    const { count } = await db.from(table).select("*", { count: "exact", head: true }).eq(owner, userId).throwOnError();
    counts.push([table, count!]);
  }
  return Object.fromEntries(counts);
}

test("settings start empty, are kept, and can be emptied again", async () => {
  expect(await getSettings(a)).toEqual({ testDate: null, dailyMinutes: null, extraTime: null });
  await saveSettings(a, { testDate: "2027-03-01", dailyMinutes: 45, extraTime: 25 });
  expect(await getSettings(a)).toEqual({ testDate: "2027-03-01", dailyMinutes: 45, extraTime: 25 });
  expect(await getSettings(b)).toEqual({ testDate: null, dailyMinutes: null, extraTime: null });
  await saveSettings(a, { testDate: null, dailyMinutes: null, extraTime: null });
  expect(await getSettings(a)).toEqual({ testDate: null, dailyMinutes: null, extraTime: null });
});

test("the download has every kind of row of the learner, and nothing of another's", async () => {
  await fill(a, "of-ann");
  await fill(b, "of-ben");
  const { data: ben } = await db.auth.admin.getUserById(b);
  const data = await exportData(a, "ann@example.test");
  const text = JSON.stringify(data);
  for (const kind of ["submission", "feedback", "draft", "text", "carte", "request", "report"]) expect(text).toContain(`${kind} of-ann`);
  expect(text).not.toContain("of-ben");
  expect(text).not.toContain(b);
  expect(text).not.toContain(ben.user!.email);
  expect(data.account.email).toBe("ann@example.test");
  for (const table of exportedTables) expect(data.data[table], table).not.toHaveLength(0);
  expect(data.data.entitlements).toHaveLength(1);
});

test("a table added later can't be left out of the download unnoticed", async () => {
  // `staff` says who may use the staff pages. `staff_used_forms` holds the random names of forms that staff sent about a learner,
  // to use each once: its user_id is that learner, but nothing in it is of any use to them. `password_notes` holds a moment for less than a minute, while they save a password.
  const known = [...exportedTables, "password_notes", "staff", "staff_used_forms"].sort();
  expect((await learnerTables()).map(([table]) => table).sort()).toEqual(known);
});

test("the answers of a test that is still running aren't in the download", async () => {
  const running = await fill(a, "of-ann");
  const { attempts } = (await exportData(a, "ann@example.test")).data;
  expect(attempts).toHaveLength(2);
  for (const attempt of attempts) {
    if (attempt.id === running) expect(attempt.responses).toBeNull();
    else expect(attempt.responses).toMatchObject([{ item_id: "l1", choice: 0, correct: true }]);
    expect(attempt).not.toHaveProperty("option_order");
  }
});

test("the download gives the level of a test only where the site does", async () => {
  await fill(a, "of-ann");
  const level = async () => (await exportData(a, "ann@example.test")).data.attempts.find(({ finished_at }) => finished_at)!.nclc;
  expect(await level()).toBe(6);
  await db.from("attempts").update({ read_as_text: ["l1"] }).eq("user_id", a).throwOnError();
  expect(await level()).toBeNull();
});

test("more rows than the database gives at once are all in the download", async () => {
  await db
    .from("review_cards")
    .insert(Array.from({ length: 1_203 }, (_, i) => ({ user_id: a, card_id: `c${i}`, fr: "Salut", en: "Hi", due: "2026-03-02" })))
    .throwOnError();
  const cards = (await exportData(a, "ann@example.test")).data.review_cards;
  expect(new Set(cards.map(({ card_id }) => card_id)).size).toBe(1_203);
});

test("deleting an account removes the learner and every row of theirs, and leaves another's untouched", async () => {
  await fill(a, "of-ann");
  await fill(b, "of-ben");
  const before = await rowsOf(b);
  expect(Object.values(await rowsOf(a)).every((count) => count > 0)).toBe(true);
  const benData = await exportData(b, "ben@example.test");

  await deleteAccount(a);
  expect(Object.values(await rowsOf(a)).every((count) => count === 0)).toBe(true);
  expect((await db.auth.admin.getUserById(a)).data.user).toBeNull();

  expect(await rowsOf(b)).toEqual(before);
  expect((await exportData(b, "ben@example.test")).data).toEqual(benData.data);
  expect((await db.auth.admin.getUserById(b)).data.user?.id).toBe(b);
  // A second press finds nothing left to delete.
  await expect(deleteAccount(a)).resolves.toBeUndefined();
});

test("an empty id deletes nobody", async () => {
  await expect(deleteAccount("")).rejects.toThrow();
  expect((await db.auth.admin.getUserById(a)).data.user?.id).toBe(a);
});
