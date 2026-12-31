// Runs against the local Supabase: npm run test:db
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { getSettings } from "@/lib/account/service";
import { answerRequest, endAccess, giveAccess } from "@/lib/admin/staff";
import { atOnce, makeStaff, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { answersTo, askForAccess, getAccess } from "./requests";

const db = createAdminClient();
let learner: string;
let staff: string;
beforeEach(async () => {
  [learner, staff] = await Promise.all([newUser(), newUser()]);
  await makeStaff(staff);
});
afterEach(async () => {
  await Promise.all([learner, staff].map((id) => db.auth.admin.deleteUser(id)));
});

const NOW = new Date("2026-03-10T12:00:00Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const ask = (note = "", now = NOW, testDate: string | null = null) => askForAccess(learner, { note, testDate }, now);
const row = async () => (await db.from("access_requests").select("note, handled_at, handled_by").eq("user_id", learner).throwOnError()).data;

test("a request is kept with its reason and exam date, and waits for an answer", async () => {
  expect(await getAccess(learner, NOW)).toEqual({ state: "none", askFrom: null });
  expect(await ask("My exam is close", NOW, "2026-09-01")).toBe("ok");
  expect(await row()).toEqual([{ note: "My exam is close", handled_at: null, handled_by: null }]);
  expect((await getSettings(learner)).testDate).toBe("2026-09-01");
  expect(await getAccess(learner, NOW)).toEqual({ state: "waiting", since: NOW.toISOString() });
});

test("both are optional, and leaving the date out keeps the one on the account", async () => {
  await db.from("profiles").update({ test_date: "2026-08-01" }).eq("id", learner).throwOnError();
  expect(await ask()).toBe("ok");
  expect(await row()).toEqual([{ note: null, handled_at: null, handled_by: null }]);
  expect((await getSettings(learner)).testDate).toBe("2026-08-01");
});

test("there is one open request, also when several are sent at once, and a second one changes nothing", async () => {
  const outcomes = await atOnce(`profiles where id = '${learner}'`, "request_access", ["a", "b", "c"].map((note) => () => ask(note)));
  expect(outcomes.sort()).toEqual(["ok", "open", "open"]);
  const [{ note }] = (await row())!;
  expect(await ask("Another reason", later(100), "2026-09-01")).toBe("open");
  expect((await row())![0].note).toBe(note);
  expect((await getSettings(learner)).testDate).toBeNull();
});

test("after a no, a new request can be sent a week later and not before", async () => {
  await ask("First");
  await answerRequest(staff, randomUUID(), learner, null, later(2));
  const askFrom = later(9).toISOString();
  expect(await getAccess(learner, later(3))).toEqual({ state: "declined", askFrom });
  expect(await ask("Second", later(8.9))).toBe("too soon");
  expect((await row())![0].note).toBe("First");
  expect(await getAccess(learner, later(9))).toEqual({ state: "declined", askFrom: null });
  expect(await ask("Second", later(9))).toBe("ok");
  expect(await row()).toEqual([{ note: "Second", handled_at: null, handled_by: null }]);
  expect(await getAccess(learner, later(9))).toMatchObject({ state: "waiting" });
});

test("a yes gives access, which nobody needs to ask for again until it has ended", async () => {
  await ask();
  await answerRequest(staff, randomUUID(), learner, later(30), later(1));
  expect(await getAccess(learner, later(2))).toEqual({ state: "premium", until: later(30).toISOString(), asked: true });
  expect(await ask("More", later(20))).toBe("premium");
  expect(await getAccess(learner, later(31))).toEqual({ state: "ended", on: later(30).toISOString(), askFrom: null });
  expect(await ask("More", later(31))).toBe("ok");
});

test("access given without a request is told apart from a yes, and once it is over the learner hears when it ended", async () => {
  await giveAccess(staff, randomUUID(), learner, later(30), NOW);
  expect(await getAccess(learner, later(1))).toEqual({ state: "premium", until: later(30).toISOString(), asked: false });
  expect(await ask("", later(1))).toBe("premium");
  expect(await getAccess(learner, later(31))).toEqual({ state: "ended", on: later(30).toISOString(), askFrom: null });
  await endAccess(staff, randomUUID(), learner, later(2));
  expect(await getAccess(learner, later(3))).toEqual({ state: "ended", on: later(2).toISOString(), askFrom: null });
});

test("a no that was followed by access isn't what the learner hears when that access is over", async () => {
  await ask();
  await answerRequest(staff, randomUUID(), learner, null, later(1));
  await giveAccess(staff, randomUUID(), learner, later(4), later(2));
  expect(await getAccess(learner, later(3))).toEqual({ state: "premium", until: later(4).toISOString(), asked: false });
  // The database still counts the week from the answer.
  expect(await getAccess(learner, later(5))).toEqual({ state: "ended", on: later(4).toISOString(), askFrom: later(8).toISOString() });
});

test("nor is a no that only closed the request, because access had been given while it was open", async () => {
  await ask();
  await giveAccess(staff, randomUUID(), learner, later(20), later(1));
  await answerRequest(staff, randomUUID(), learner, null, later(2));
  expect(await getAccess(learner, later(3))).toMatchObject({ state: "premium", asked: false });
  expect(await getAccess(learner, later(21))).toEqual({ state: "ended", on: later(20).toISOString(), askFrom: null });
});

test("a no to someone whose access was over already is a no", async () => {
  await giveAccess(staff, randomUUID(), learner, later(1), NOW);
  await ask("Once more", later(2));
  expect(await getAccess(learner, later(2))).toMatchObject({ state: "waiting" });
  await answerRequest(staff, randomUUID(), learner, null, later(3));
  expect(await getAccess(learner, later(4))).toEqual({ state: "declined", askFrom: later(10).toISOString() });
});

test("the answer is what staff recorded for the latest request, and nobody is told of a no that isn't on record", async () => {
  const other = await newUser();
  try {
    expect(await answersTo([])).toEqual(new Map());
    await ask();
    expect(await answersTo([learner, other])).toEqual(new Map());
    await answerRequest(staff, randomUUID(), learner, null, later(1), "Not now");
    expect(await answersTo([learner, other])).toEqual(new Map([[learner, { granted: false, staffId: staff, note: "Not now" }]]));
    await ask("Again", later(9));
    await answerRequest(staff, randomUUID(), learner, later(30), later(10));
    await askForAccess(other, { note: "", testDate: null }, NOW);
    await db.from("access_requests").update({ handled_at: later(1).toISOString() }).eq("user_id", other).throwOnError();
    expect(await answersTo([learner, other])).toEqual(new Map([[learner, { granted: true, staffId: staff, note: null }]]));
    expect(await getAccess(other, later(2))).toEqual({ state: "none", askFrom: later(8).toISOString() });
  } finally {
    await db.auth.admin.deleteUser(other);
  }
});

test("another learner has a request of their own and can't see this one", async () => {
  const other = await newUser();
  try {
    await ask("Between us");
    expect(await getAccess(other, NOW)).toEqual({ state: "none", askFrom: null });
    expect(await askForAccess(other, { note: "Mine", testDate: null }, NOW)).toBe("ok");
    expect((await row())![0].note).toBe("Between us");

    const { data } = await db.auth.admin.getUserById(other);
    const link = await db.auth.admin.generateLink({ type: "magiclink", email: data.user!.email! });
    const browser = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const signedIn = await browser.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties!.hashed_token });
    expect(signedIn.error).toBeNull();
    expect((await browser.from("access_requests").select("note").throwOnError()).data).toEqual([{ note: "Mine" }]);
    // Nor ask in the name of someone else, or answer: only the server can.
    const { error } = await browser.rpc("request_access", { p_user: learner, p_note: "", p_test_date: null, p_now: NOW.toISOString(), p_wait_days: 0 });
    expect(error?.code).toBe("42501");
  } finally {
    await db.auth.admin.deleteUser(other);
  }
});

test("a learner whose account is gone gets no request", async () => {
  await db.auth.admin.deleteUser(learner);
  await expect(ask()).rejects.toMatchObject({ code: "NOT_FOUND" });
});
