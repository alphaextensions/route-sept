// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { atOnce, givePremium, makeStaff, newUser, openSession } from "@/lib/attempts/test-session";
import { premiumUntil } from "@/lib/course/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { answerRequest, endAccess, giveAccess, isStaff, removeNote, requireStaff, resolveReport } from "./staff";

const verifiedUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ verifiedUser }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));

const db = createAdminClient();
const NOW = new Date();
const daysOn = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
const YEAR = daysOn(365);

let staff: string;
let learner: string;
beforeEach(async () => {
  [staff, learner] = await Promise.all([newUser(), newUser()]);
  await makeStaff(staff);
});
afterEach(async () => {
  await Promise.all([staff, learner].map((id) => db.auth.admin.deleteUser(id)));
  // The server can't delete these, and they outlive the accounts.
  const session = await openSession();
  await session.run(`delete from admin_audit where target_user in ('${staff}', '${learner}');`);
  session.close();
});

async function audited() {
  const { data } = await db
    .from("admin_audit")
    .select("staff_id, action, target_user, detail")
    .in("target_user", [staff, learner])
    .order("id")
    .throwOnError();
  return data;
}
const record = (action: string, detail = {}) => ({ staff_id: staff, action, target_user: learner, detail });

async function askForAccess() {
  await db.from("access_requests").insert({ user_id: learner, note: "Please" }).throwOnError();
}
async function request() {
  const { data } = await db.from("access_requests").select("handled_at, handled_by").eq("user_id", learner).single().throwOnError();
  return data;
}
async function reportProblem(): Promise<number> {
  const row = { user_id: learner, lesson_id: "m01-l1", step_id: "c1", note: "Two right answers" };
  const { data } = await db.from("problem_reports").insert(row).select("id").single().throwOnError();
  return data!.id;
}

test("only those in the staff table are staff, and only while they are in it", async () => {
  expect(await isStaff(staff)).toBe(true);
  expect(await isStaff(learner)).toBe(false);
  verifiedUser.mockResolvedValue({ id: staff, email: "staff@example.test" });
  expect(await requireStaff()).toEqual({ id: staff, email: "staff@example.test" });
  await db.from("staff").delete().eq("user_id", staff).throwOnError();
  await expect(requireStaff()).rejects.toThrow("not found");
});

test("a learner and a signed-out visitor get not found", async () => {
  verifiedUser.mockResolvedValue({ id: learner, email: "learner@example.test" });
  await expect(requireStaff()).rejects.toThrow("not found");
  verifiedUser.mockResolvedValue(null);
  await expect(requireStaff()).rejects.toThrow("not found");
});

test("when sign-in can't be checked it is an error, not 'not found'", async () => {
  verifiedUser.mockRejectedValue(new Error("Couldn't check who is signed in"));
  await expect(requireStaff()).rejects.toThrow("Couldn't check who is signed in");
});

test("giving and ending access are recorded, and access follows at once", async () => {
  await giveAccess(staff, randomUUID(), learner, YEAR, NOW);
  expect(await premiumUntil(learner, NOW)).toEqual(YEAR);
  await endAccess(staff, randomUUID(), learner, NOW);
  expect(await premiumUntil(learner, NOW)).toBeNull();
  expect(await audited()).toEqual([record("premium.give", { until: expect.any(String) }), record("premium.end")]);
  expect(new Date((await audited())[0].detail.until)).toEqual(YEAR);
});

test("ending access also ends what hasn't started yet", async () => {
  await givePremium(learner, { starts_at: daysOn(10).toISOString() });
  await endAccess(staff, randomUUID(), learner, NOW);
  expect(await premiumUntil(learner, daysOn(20))).toBeNull();
});

test("what changes nothing is refused and not recorded", async () => {
  await expect(endAccess(staff, randomUUID(), learner, NOW)).rejects.toThrow("ALREADY_FINISHED");
  await givePremium(learner, { expires_at: YEAR.toISOString() });
  await expect(giveAccess(staff, randomUUID(), learner, YEAR, NOW)).rejects.toThrow("ALREADY_FINISHED");
  await expect(giveAccess(staff, randomUUID(), learner, NOW, NOW)).rejects.toThrow("INVALID");
  await expect(giveAccess(staff, randomUUID(), learner, new Date(NaN), NOW)).rejects.toThrow("INVALID");
  await expect(giveAccess(staff, randomUUID(), "00000000-0000-4000-8000-000000000000", YEAR, NOW)).rejects.toThrow("NOT_FOUND");
  expect(await audited()).toEqual([]);
});

test("a double click gives access once", async () => {
  const give = () => giveAccess(staff, randomUUID(), learner, YEAR, NOW).then(() => "ok", (error: Error) => error.message);
  const outcomes = await atOnce(`profiles where id = '${learner}'`, "staff_give_premium", [give, give]);
  expect(outcomes.sort()).toEqual(["ALREADY_FINISHED", "ok"]);
  expect(await audited()).toHaveLength(1);
});

test("the same form gives access once, though each time it is sent the end is later", async () => {
  const form = randomUUID();
  expect(await giveAccess(staff, form, learner, YEAR, NOW)).toBe(true);
  const [now, until] = [new Date(NOW.getTime() + 5_000), new Date(YEAR.getTime() + 5_000)];
  expect(await giveAccess(staff, form, learner, until, now)).toBe(false);
  expect(await premiumUntil(learner, now)).toEqual(YEAR);
  // Also when it is sent again after the access was ended, and at the same moment as itself.
  await endAccess(staff, randomUUID(), learner, now);
  expect(await giveAccess(staff, form, learner, until, now)).toBe(false);
  expect(await premiumUntil(learner, now)).toBeNull();
  expect((await audited()).map(({ action }) => action)).toEqual(["premium.give", "premium.end"]);

  const other = randomUUID();
  const give = (until: Date) => () => giveAccess(staff, other, learner, until, now);
  const outcomes = await atOnce(`profiles where id = '${learner}'`, "staff_give_premium", [give(YEAR), give(until)]);
  expect(outcomes.sort()).toEqual([false, true]);
  expect(await audited()).toHaveLength(3);
});

test("an old form ends, answers and resolves nothing new", async () => {
  const [end, answer, resolve] = [randomUUID(), randomUUID(), randomUUID()];
  await givePremium(learner);
  await askForAccess();
  const id = await reportProblem();
  await endAccess(staff, end, learner, NOW);
  await answerRequest(staff, answer, learner, null, NOW);
  await resolveReport(staff, resolve, id, NOW);
  await givePremium(learner);
  await db.from("access_requests").update({ handled_at: null, handled_by: null }).eq("user_id", learner).throwOnError();
  const next = await reportProblem();
  expect(await endAccess(staff, end, learner, NOW)).toBe(false);
  expect(await answerRequest(staff, answer, learner, YEAR, NOW)).toBe(false);
  expect(await resolveReport(staff, resolve, next, NOW)).toBe(false);
  expect(await premiumUntil(learner, NOW)).not.toBeNull();
  expect(await request()).toEqual({ handled_at: null, handled_by: null });
  expect(await audited()).toHaveLength(3);
});

test("a form that found nothing to change does nothing later either", async () => {
  const [give, end, answer] = [randomUUID(), randomUUID(), randomUUID()];
  await expect(endAccess(staff, end, learner, NOW)).rejects.toThrow("ALREADY_FINISHED");
  await givePremium(learner, { expires_at: YEAR.toISOString() });
  await expect(giveAccess(staff, give, learner, YEAR, NOW)).rejects.toThrow("ALREADY_FINISHED");
  await askForAccess();
  await answerRequest(staff, randomUUID(), learner, null, NOW);
  await expect(answerRequest(staff, answer, learner, YEAR, NOW)).rejects.toThrow("ALREADY_FINISHED");

  expect(await endAccess(staff, end, learner, NOW)).toBe(false);
  expect(await premiumUntil(learner, NOW)).toEqual(YEAR);
  await endAccess(staff, randomUUID(), learner, NOW);
  await db.from("access_requests").update({ handled_at: null, handled_by: null }).eq("user_id", learner).throwOnError();
  expect(await giveAccess(staff, give, learner, YEAR, NOW)).toBe(false);
  expect(await answerRequest(staff, answer, learner, YEAR, NOW)).toBe(false);
  // Nor in the name of another action.
  expect(await answerRequest(staff, give, learner, YEAR, NOW)).toBe(false);
  expect(await premiumUntil(learner, NOW)).toBeNull();
  expect(await request()).toEqual({ handled_at: null, handled_by: null });
  expect((await audited()).map(({ action }) => action)).toEqual(["request.decline", "premium.end"]);
});

test("a note can be taken out of the record, which keeps the rest and says who did it", async () => {
  await giveAccess(staff, randomUUID(), learner, YEAR, NOW, "Ann Lee, 555 0100");
  const { data } = await db.from("admin_audit").select("id").eq("target_user", learner).single().throwOnError();
  const id = data!.id;
  await expect(removeNote(learner, id, NOW)).rejects.toThrow("NOT_FOUND");
  expect((await audited())[0].detail.note).toBe("Ann Lee, 555 0100");
  await removeNote(staff, id, NOW);
  await expect(removeNote(staff, id, NOW)).rejects.toThrow("ALREADY_FINISHED");
  await expect(removeNote(staff, -1, NOW)).rejects.toThrow("NOT_FOUND");
  expect(await audited()).toEqual([
    record("premium.give", { until: expect.any(String), note: "[removed]" }), record("note.remove", { entry: id }),
  ]);
  const { data: rest } = await db.from("admin_audit").select("id").eq("target_user", learner).eq("action", "note.remove").single().throwOnError();
  await expect(removeNote(staff, rest!.id, NOW)).rejects.toThrow("NOT_FOUND"); // it has no note
});

test("a request is granted or declined once, and granting gives the access", async () => {
  await expect(answerRequest(staff, randomUUID(), learner, YEAR, NOW)).rejects.toThrow("NOT_FOUND");
  await askForAccess();
  await answerRequest(staff, randomUUID(), learner, YEAR, NOW);
  expect(await premiumUntil(learner, NOW)).toEqual(YEAR);
  expect(await request()).toEqual({ handled_at: expect.any(String), handled_by: staff });
  await expect(answerRequest(staff, randomUUID(), learner, null, NOW)).rejects.toThrow("ALREADY_FINISHED");
  expect(await audited()).toEqual([record("request.grant", { until: expect.any(String) })]);
});

test("a declined request gives nothing", async () => {
  await askForAccess();
  await answerRequest(staff, randomUUID(), learner, null, NOW);
  expect(await premiumUntil(learner, NOW)).toBeNull();
  expect((await request())?.handled_by).toBe(staff);
  expect(await audited()).toEqual([record("request.decline")]);
});

test("granting a request never shortens access the learner has", async () => {
  await givePremium(learner, { expires_at: YEAR.toISOString() });
  await askForAccess();
  await answerRequest(staff, randomUUID(), learner, daysOn(30), NOW);
  expect(await premiumUntil(learner, NOW)).toEqual(YEAR);
});

test("a problem report is closed once", async () => {
  const id = await reportProblem();
  await resolveReport(staff, randomUUID(), id, NOW);
  await expect(resolveReport(staff, randomUUID(), id, NOW)).rejects.toThrow("ALREADY_FINISHED");
  await expect(resolveReport(staff, randomUUID(), -1, NOW)).rejects.toThrow("NOT_FOUND");
  const { data } = await db.from("problem_reports").select("resolved_at").eq("id", id).single().throwOnError();
  expect(new Date(data!.resolved_at)).toEqual(NOW);
  expect(await audited()).toEqual([record("report.resolve", { report: id, lesson: "m01-l1", step: "c1" })]);
});

test("someone who isn't staff, or isn't any more, changes nothing", async () => {
  await askForAccess();
  await givePremium(learner);
  const id = await reportProblem();
  const until = await premiumUntil(learner, NOW);
  await db.from("staff").delete().eq("user_id", staff).throwOnError();
  for (const actor of [staff, learner]) {
    await expect(giveAccess(actor, randomUUID(), learner, daysOn(900), NOW)).rejects.toThrow("NOT_FOUND");
    await expect(endAccess(actor, randomUUID(), learner, NOW)).rejects.toThrow("NOT_FOUND");
    await expect(answerRequest(actor, randomUUID(), learner, daysOn(900), NOW)).rejects.toThrow("NOT_FOUND");
    await expect(resolveReport(actor, randomUUID(), id, NOW)).rejects.toThrow("NOT_FOUND");
  }
  expect(await premiumUntil(learner, NOW)).toEqual(until);
  expect(await request()).toEqual({ handled_at: null, handled_by: null });
  const { data } = await db.from("problem_reports").select("resolved_at").eq("id", id).single().throwOnError();
  expect(data).toEqual({ resolved_at: null });
  expect(await audited()).toEqual([]);
});

test("a note goes into the record and nowhere else", async () => {
  const note = "Paid by transfer";
  await askForAccess();
  await answerRequest(staff, randomUUID(), learner, YEAR, NOW, note);
  await endAccess(staff, randomUUID(), learner, NOW, note);
  await giveAccess(staff, randomUUID(), learner, YEAR, NOW, note);
  await resolveReport(staff, randomUUID(), await reportProblem(), NOW, note);
  expect((await audited()).map(({ action, detail }) => [action, detail.note])).toEqual([
    ["request.grant", note], ["premium.end", note], ["premium.give", note], ["report.resolve", note],
  ]);
  // The learner may read this row.
  const { data } = await db.from("access_requests").select("*").eq("user_id", learner).single().throwOnError();
  expect(JSON.stringify(data)).not.toContain(note);
});

test("a note that is too long stops the action", async () => {
  await expect(giveAccess(staff, randomUUID(), learner, YEAR, NOW, "x".repeat(501))).rejects.toThrow("22023");
  expect(await premiumUntil(learner, NOW)).toBeNull();
  expect(await audited()).toEqual([]);
});

test("no staff function takes null, or a grant without an end date", async () => {
  await askForAccess();
  await givePremium(learner);
  const id = await reportProblem();
  const [until, now] = [YEAR.toISOString(), NOW.toISOString()];
  const good: Record<string, Record<string, unknown>> = {
    staff_give_premium: { p_staff: staff, p_user: learner, p_until: daysOn(900).toISOString(), p_note: "", p_request: randomUUID(), p_now: now },
    staff_end_premium: { p_staff: staff, p_user: learner, p_note: "", p_request: randomUUID(), p_now: now },
    staff_answer_request: { p_staff: staff, p_user: learner, p_grant: true, p_until: until, p_note: "", p_request: randomUUID(), p_now: now },
    staff_remove_note: { p_staff: staff, p_entry: 1, p_now: now },
    staff_resolve_report: { p_staff: staff, p_report: id, p_note: "", p_request: randomUUID(), p_now: now },
  };
  for (const [name, args] of Object.entries(good)) {
    for (const key of Object.keys(args)) {
      const { error } = await db.rpc(name, { ...args, [key]: null });
      expect([name, key, error?.code]).toEqual([name, key, "22023"]);
    }
  }
  const declinedUntil = await db.rpc("staff_answer_request", { ...good.staff_answer_request, p_grant: false });
  expect(declinedUntil.error?.code).toBe("22023");
  expect(await audited()).toEqual([]);
  expect(await request()).toEqual({ handled_at: null, handled_by: null });
});

test("when the record can't be written, nothing changes", async () => {
  await askForAccess();
  await givePremium(learner);
  const id = await reportProblem();
  await endAccess(staff, randomUUID(), learner, NOW, "Private");
  await givePremium(learner);
  const entry = (await db.from("admin_audit").select("id").eq("target_user", learner).single().throwOnError()).data!.id;
  const until = await premiumUntil(learner, NOW);
  // A record without an action is refused by the table, so this stands for any failure while it is written.
  const session = await openSession();
  try {
    await session.run(`begin;
      alter table admin_audit add constraint test_refuses check (target_user <> '${learner}') not valid;
      set local role service_role;
      create function pg_temp.fails(q text) returns text language plpgsql as $$
        begin execute q; return 'went through'; exception when check_violation then return 'refused'; end $$;`);
    const args = `'${staff}', '${learner}'`;
    for (const query of [
      `select staff_give_premium(${args}, now() + interval '900 days', '', gen_random_uuid(), now())`,
      `select staff_end_premium(${args}, '', gen_random_uuid(), now())`,
      `select staff_answer_request(${args}, true, now() + interval '900 days', '', gen_random_uuid(), now())`,
      `select staff_answer_request(${args}, false, null, '', gen_random_uuid(), now())`,
      `select staff_resolve_report('${staff}', ${id}, '', gen_random_uuid(), now())`,
      `select staff_remove_note('${staff}', ${entry}, now())`,
    ]) {
      expect([query, await session.run(`select pg_temp.fails($q$${query}$q$);`)]).toEqual([query, "refused"]);
    }
    expect(await session.run(`select count(*) from entitlements where user_id = '${learner}' and revoked_at is null;`)).toBe("1");
    expect(await session.run(`select count(*) from access_requests where user_id = '${learner}' and handled_at is null;`)).toBe("1");
    expect(await session.run(`select count(*) from problem_reports where id = ${id} and resolved_at is null;`)).toBe("1");
    expect(await session.run(`select detail ->> 'note' from admin_audit where id = ${entry};`)).toBe("Private");
    await session.run("rollback;");
  } finally {
    session.close();
  }
  expect(await premiumUntil(learner, NOW)).toEqual(until);
});

test("the record outlives both accounts, and the server can't change it", async () => {
  await giveAccess(staff, randomUUID(), learner, YEAR, NOW);
  await Promise.all([staff, learner].map((id) => db.auth.admin.deleteUser(id)));
  expect((await db.from("admin_audit").delete().eq("target_user", learner)).error?.code).toBe("42501");
  expect((await db.from("admin_audit").update({ action: "x" }).eq("target_user", learner)).error?.code).toBe("42501");
  expect(await audited()).toEqual([record("premium.give", { until: expect.any(String) })]);
});

test("the staff command adds and removes by email, and records each change", async () => {
  const { data } = await db.auth.admin.getUserById(learner);
  const run = (...args: string[]) => spawnSync(process.execPath, ["scripts/staff.ts", ...args], { encoding: "utf8" });
  const email = data.user!.email!;
  for (const [args, status, after] of [
    [["add", email.toUpperCase()], 0, true],
    [["add", email], 0, true],
    [["remove", email], 0, false],
    [["remove", email], 0, false],
    [["add", "nobody@example.test"], 1, false],
    [["promote", email], 1, false],
  ] as const) {
    expect([args[0], run(...args).status]).toEqual([args[0], status]);
    expect(await isStaff(learner)).toBe(after);
  }
  expect(await audited()).toEqual(
    ["scripts/staff.ts add", "scripts/staff.ts remove"].map((action) => ({ ...record(action), staff_id: null })),
  );
});
