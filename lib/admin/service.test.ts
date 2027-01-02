// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { givePremium, makeStaff, openSession } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getLearner, getOverview, LATEST, lessonResults, listAudit, listLearners, listReports, listRequests, openReportsOf, PER_PAGE, stepResults,
} from "./service";
import { answerRequest, endAccess, giveAccess, resolveReport } from "./staff";

const db = createAdminClient();
const NOW = new Date();
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
/** Others use this database too, so everything here is found by names that only this file has. */
const mark = `admin-${randomUUID().slice(0, 8)}`;
/** Like the ids of lessons, which begin with "m": a mock exam is no lesson. */
const LESSON = `m-${mark}`;
const SECRET = "Texte privé de l'apprenant";

const made: string[] = [];
async function account(name: string, confirmed = true): Promise<string> {
  const { data, error } = await db.auth.admin.createUser({ email: `${mark}-${name}@example.test`, email_confirm: confirmed });
  if (error) throw error;
  made.push(data.user.id);
  return data.user.id;
}
const emailOf = (name: string) => `${mark}-${name}@example.test`;

let staff: string;
let ann: string;
let ben: string;
beforeAll(async () => {
  staff = await account("staff");
  await makeStaff(staff);
  ann = await account("ann");
  ben = await account("ben");
  await givePremium(ann, { expires_at: later(30).toISOString() });
  await db.from("lesson_progress").insert([
    {
      user_id: ann, lesson_id: LESSON, step: 9, first_right: 1, marked: 2, done_at: NOW.toISOString(), updated_at: later(-1).toISOString(),
      answers: { c1: { right: true, tries: 1 }, c2: { right: true, tries: 2 } },
    },
    { user_id: ann, lesson_id: "x01-reading", step: 39, first_right: 1, marked: 2, done_at: later(-1).toISOString(), updated_at: later(-1).toISOString(), answers: {} },
    { user_id: ben, lesson_id: LESSON, step: 2, updated_at: later(-20).toISOString(), answers: { c1: { right: false, tries: 1 } } },
  ]).throwOnError();
  await db.from("lesson_work").insert({
    user_id: ann, lesson_id: LESSON, step_id: "w1", body: SECRET, rev: 1, writer: randomUUID(),
  }).throwOnError();
});
afterAll(async () => {
  await Promise.all(made.map((id) => db.auth.admin.deleteUser(id)));
  const session = await openSession();
  await session.run(`delete from admin_audit where target_user in (${made.map((id) => `'${id}'`).join(", ")});`);
  session.close();
});

const find = (search: string, access: "all" | "premium" | "free" = "all", page = 1) => listLearners({ search, access, page }, NOW);
const names = async (...args: Parameters<typeof find>) => (await find(...args)).rows.map(({ email }) => email);

test("learners are found by the whole email or its beginning, in any case, newest first", async () => {
  expect(await names(mark)).toEqual([emailOf("ben"), emailOf("ann"), emailOf("staff")]);
  expect(await names(emailOf("ann").toUpperCase())).toEqual([emailOf("ann")]);
  expect(await names("example.test")).toEqual([]);
  // Signs that mean something in a pattern are just signs here.
  expect(await names(`${mark.slice(0, -1)}_`)).toEqual([]);
  expect(await names("%")).toEqual([]);
});

test("the list says who has premium, what they finished and when they were last active", async () => {
  const { rows, total } = await find(mark);
  expect(total).toBe(3);
  expect(rows.find(({ id }) => id === ann)).toMatchObject({ premiumUntil: later(30).toISOString(), lessonsDone: 1 });
  expect(rows.find(({ id }) => id === ben)).toMatchObject({ premiumUntil: null, lessonsDone: 0, lastActive: later(-20).toISOString() });
  expect(await names(mark, "premium")).toEqual([emailOf("ann")]);
  expect(await names(mark, "free")).toEqual([emailOf("ben"), emailOf("staff")]);
});

test("an address that was never confirmed is no learner", async () => {
  await account("typo", false);
  const session = await openSession();
  await session.run(`update auth.users set email_confirmed_at = null where email = '${emailOf("typo")}';`);
  session.close();
  expect(await names(emailOf("typo"))).toEqual([]);
});

test("the list comes in pages, without gaps or repeats", async () => {
  await Promise.all(Array.from({ length: PER_PAGE + 2 }, (_, i) => account(`page-${i}`)));
  const [first, second, third] = await Promise.all([1, 2, 3].map((page) => find(`${mark}-page`, "all", page)));
  expect([first.rows.length, second.rows.length, third.rows.length]).toEqual([PER_PAGE, 2, 0]);
  expect(first.total).toBe(PER_PAGE + 2);
  expect(new Set([...first.rows, ...second.rows].map(({ id }) => id)).size).toBe(PER_PAGE + 2);
});

test("one learner: account, access, reports and what staff did, and none of their texts", async () => {
  await db.from("profiles").update({ test_date: "2027-05-04" }).eq("id", ann).throwOnError();
  const { data } = await db.from("problem_reports")
    .insert({ user_id: ann, lesson_id: LESSON, step_id: "c2", note: "Two right answers" }).select("id").single().throwOnError();
  await giveAccess(staff, randomUUID(), ann, later(90), NOW, "Paid by transfer");
  const learner = await getLearner(ann, NOW);
  expect(learner).toMatchObject({
    email: emailOf("ann"), testDate: "2027-05-04", premiumUntil: later(90).toISOString(), initialTest: null, request: null,
    reports: [{ id: data!.id, lessonId: LESSON, stepId: "c2", note: "Two right answers", resolved: null }],
    audit: [{ action: "premium.give", staff: emailOf("staff"), until: later(90).toISOString(), note: "Paid by transfer" }],
  });
  expect(learner!.access.map(({ expiresAt }) => expiresAt)).toEqual([later(90), later(30)].map((date) => date.toISOString()));
  expect(JSON.stringify(learner)).not.toContain(SECRET);
  await endAccess(staff, randomUUID(), ann, NOW);
  const ended = await getLearner(ann, NOW);
  expect(ended?.premiumUntil).toBeNull();
  expect(ended?.access.every(({ revokedAt }) => revokedAt === NOW.toISOString())).toBe(true);
  expect(await getLearner(randomUUID())).toBeNull();
});

test("a learner's forms are new ones after each action or refused form, but not after notes were removed", async () => {
  const gus = await account("gus");
  const forms = async () => (await getLearner(gus, NOW))!.formState;
  const seen = [await forms()];
  await giveAccess(staff, randomUUID(), gus, later(90), NOW, "Paid");
  seen.push(await forms());
  const removed = { staff_id: staff, action: "note.remove", target_user: gus };
  await db.from("admin_audit").insert(Array(LATEST + 1).fill(removed)).throwOnError();
  expect((await getLearner(gus, NOW))!.audit.every(({ action }) => action === "note.remove")).toBe(true);
  expect(await forms()).toBe(seen[1]);
  // The next form may ask for longer, so it can't be the one that was refused.
  await expect(giveAccess(staff, randomUUID(), gus, later(30), NOW)).rejects.toThrow("ALREADY_FINISHED");
  seen.push(await forms());
  await endAccess(staff, randomUUID(), gus, NOW);
  seen.push(await forms());
  expect(new Set(seen).size).toBe(4);
});

test("the initial test shows how many were right in listening and reading", async () => {
  const ids = [randomUUID(), randomUUID()];
  await db.from("attempts").insert(ids.map((id, i) => ({
    id, user_id: ben, paper: "LR"[i], set_kind: "level", mode: "exam", content_version: 1, item_ids: ["a", "b"], option_order: {},
    started_at: later(-20).toISOString(), finished_at: later(-20).toISOString(),
  }))).throwOnError();
  await db.from("responses").insert([
    { attempt_id: ids[0], item_id: "a", choice: 0, correct: true },
    { attempt_id: ids[0], item_id: "b", choice: 1, correct: false },
  ]).throwOnError();
  const checks = { user_id: ben, listening_id: ids[0], reading_id: ids[1], speaking_skipped: true, started_at: later(-20).toISOString() };
  await db.from("checks").insert({ ...checks, finished_at: later(-20).toISOString() }).throwOnError();
  expect((await getLearner(ben, NOW))?.initialTest).toEqual({ finishedAt: later(-20).toISOString(), listening: { correct: 1, answered: 2, total: 2, asText: 0 }, reading: { correct: 0, answered: 0, total: 2, asText: 0 } });
});

/** Reads a list from its first page until `enough`, as other tests have rows in it too. */
async function rowsUntil<Row>(list: (page: number) => Promise<{ rows: Row[]; more: boolean }>, enough: (rows: Row[]) => boolean): Promise<Row[]> {
  const rows: Row[] = [];
  for (let page = 1; ; page++) {
    const { rows: next, more } = await list(page);
    rows.push(...next);
    if (enough(rows) || !more) return rows;
  }
}

test("requests: waiting ones first, then answered ones with who, when and why", async () => {
  const [cam, dee, eve] = [await account("cam"), await account("dee"), await account("eve")];
  await db.from("access_requests").insert([
    { user_id: cam, note: "My exam is in May", created_at: later(-3).toISOString() },
    { user_id: dee, note: null, created_at: later(-2).toISOString() },
    { user_id: eve, note: "Please", created_at: later(-4).toISOString() },
  ]).throwOnError();
  await answerRequest(staff, randomUUID(), cam, later(60), NOW, "Paid");
  await answerRequest(staff, randomUUID(), dee, null, NOW, "No payment");
  const mine = [cam, dee, eve];
  const rows = (await rowsUntil((page) => listRequests(page, NOW), () => false)).filter(({ userId }) => mine.includes(userId));
  expect(rows.map(({ userId }) => userId)).toEqual([eve, cam, dee]);
  expect(rows).toMatchObject([
    { email: emailOf("eve"), note: "Please", answer: null, premiumUntil: null },
    { answer: { granted: true, at: NOW.toISOString(), by: { email: emailOf("staff") }, note: "Paid" }, premiumUntil: later(60).toISOString() },
    { answer: { granted: false, by: { email: emailOf("staff") }, note: "No payment" }, premiumUntil: null },
  ]);
});

test("a request or report that was closed without a record says only when", async () => {
  const fay = await account("fay");
  const closed = { user_id: fay, created_at: later(-1).toISOString() };
  await db.from("access_requests").insert({ ...closed, handled_at: NOW.toISOString() }).throwOnError();
  await db.from("problem_reports").insert({ ...closed, lesson_id: `${mark}-f`, resolved_at: NOW.toISOString() }).throwOnError();
  const request = (await rowsUntil((page) => listRequests(page, NOW), (rows) => rows.some(({ userId }) => userId === fay))).find(({ userId }) => userId === fay);
  expect(request?.answer).toEqual({ granted: null, at: NOW.toISOString(), by: null, note: null });
  expect((await getLearner(fay, NOW))?.reports[0].resolved).toEqual({ at: NOW.toISOString(), by: null, note: null });
});

test("a report resolved by an account that was deleted says so", async () => {
  const past = await account("past");
  await makeStaff(past);
  const { data } = await db.from("problem_reports").insert({ user_id: ben, lesson_id: `${mark}-p`, step_id: "a" }).select("id").single().throwOnError();
  await resolveReport(past, randomUUID(), data!.id, NOW);
  await db.auth.admin.deleteUser(past);
  expect((await getLearner(ben, NOW))?.reports.find(({ id }) => id === data!.id)?.resolved?.by).toEqual({ email: null });
});

test("reports: open ones first and by step, then resolved ones with who and why", async () => {
  const report = async (user_id: string, step_id: string) =>
    (await db.from("problem_reports").insert({ user_id, lesson_id: `${mark}-r`, step_id, note: step_id }).select("id").single().throwOnError()).data!.id;
  const [b1, a1, b2, a2] = [await report(ann, "b"), await report(ann, "a"), await report(ben, "b"), await report(ben, "a")];
  await resolveReport(staff, randomUUID(), b1, NOW, "Fixed the key");
  const rows = (await rowsUntil(listReports, () => false)).filter(({ lessonId }) => lessonId === `${mark}-r`);
  expect(rows.map(({ id }) => id)).toEqual([a1, a2, b2, b1]);
  expect(rows[0]).toMatchObject({ email: emailOf("ann"), resolved: null });
  expect(rows[3].resolved).toEqual({ at: NOW.toISOString(), by: { email: emailOf("staff") }, note: "Fixed the key" });
  expect(await openReportsOf(`${mark}-r`)).toEqual(new Map([["a", 2], ["b", 1]]));
});

test("the record is newest first and names a deleted account no more", async () => {
  const gone = await account("gone");
  await giveAccess(staff, randomUUID(), gone, later(10), NOW);
  await endAccess(staff, randomUUID(), gone, NOW, "Refund");
  await db.auth.admin.deleteUser(gone);
  const isMine = ({ learner }: { learner: { id: string } | null }) => learner?.id === gone;
  const rows = (await rowsUntil(listAudit, (rows) => rows.filter(isMine).length === 2)).filter(isMine);
  expect(rows).toMatchObject([
    { action: "premium.end", staff: emailOf("staff"), learner: { email: null }, note: "Refund", until: null },
    { action: "premium.give", until: later(10).toISOString(), note: null },
  ]);
});

test("results of a lesson: who began and finished it, and each step right first time", async () => {
  expect(await lessonResults([LESSON, `${LESSON}-x`])).toEqual(new Map([[LESSON, { started: 2, finished: 1, firstRight: 1, marked: 2 }]]));
  expect(await stepResults(LESSON)).toEqual(new Map([["c1", { answered: 2, firstRight: 1 }], ["c2", { answered: 1, firstRight: 0 }]]));
  expect(await stepResults(`${LESSON}-x`)).toEqual(new Map());
});

/** The overview inside one transaction that is undone, so that what others do at the moment doesn't count. */
test("the overview counts what is there now and what happened in the last 7 days", async () => {
  const session = await openSession();
  const read = async () => JSON.parse(await session.run("select admin_overview(now() + interval '1 second');"));
  try {
    await session.run("begin isolation level repeatable read;");
    const before = await read();
    const [x, y] = [randomUUID(), randomUUID()];
    await session.run(`
      insert into auth.users (id, email, email_confirmed_at, created_at) values
        ('${x}', '${mark}-x@example.test', now(), now()), ('${y}', '${mark}-y@example.test', now(), now() - interval '8 days');
      insert into auth.users (id, email, created_at) values (gen_random_uuid(), '${mark}-z@example.test', now());
      insert into lesson_progress (user_id, lesson_id, done_at, updated_at) values
        ('${x}', 'm01-l1', now(), now()), ('${x}', 'm01-l2', null, now()), ('${y}', 'm01-l1', now() - interval '8 days', now() - interval '8 days');
      insert into entitlements (user_id, product, starts_at, expires_at, revoked_at) values
        ('${x}', 'course', now(), now() + interval '1 day', null), ('${x}', 'course', now(), now() + interval '2 days', null),
        ('${y}', 'course', now(), now() + interval '1 day', now()), ('${y}', 'course', now() - interval '9 days', now() - interval '1 day', null);
      insert into access_requests (user_id, handled_at) values ('${x}', null), ('${y}', now());
      insert into problem_reports (user_id, lesson_id, resolved_at) values ('${x}', 'm01-l1', null), ('${x}', 'm01-l1', now());
      insert into checks (user_id, finished_at, started_at) values ('${y}', now() - interval '30 days', now() - interval '30 days');`);
    const after = await read();
    const added = Object.fromEntries(Object.entries(after).map(([key, value]) => [key, Number(value) - before[key]]));
    expect(added).toEqual({
      learners: 2, newLearners: 1, active: 1, premium: 1, testsFinished: 1, lessonsFinished: 1, openRequests: 1, openReports: 1,
    });
    await session.run("rollback;");
  } finally {
    session.close();
  }
  expect(Object.keys(await getOverview())).toHaveLength(8);
});

test("no reading function takes a value it doesn't know", async () => {
  const good = { p_search: "", p_access: "all", p_limit: 1, p_offset: 0, p_now: NOW.toISOString() };
  for (const bad of [...Object.keys(good).map((key) => ({ [key]: null })), { p_access: "x" }, { p_limit: 0 }, { p_offset: -1 }]) {
    expect([bad, (await db.rpc("admin_learners", { ...good, ...bad })).error?.code]).toEqual([bad, "22023"]);
  }
  expect((await db.rpc("admin_overview", { p_now: null })).error?.code).toBe("22023");
});
