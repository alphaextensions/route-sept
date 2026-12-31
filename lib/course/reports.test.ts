// Runs against the local Supabase: npm run test:db
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { givePremium, newUser } from "@/lib/attempts/test-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { reportProblem } from "./reports";

vi.mock("./content", async (original) =>
  (await original<typeof import("./content")>()).loadCourse((await import("./test-course")).testBundle),
);

const db = createAdminClient();
let learner: string;
beforeEach(async () => void (learner = await newUser()));
afterEach(async () => void (await db.auth.admin.deleteUser(learner)));

const reports = async () =>
  (await db.from("problem_reports").select("lesson_id, step_id, note, resolved_at").eq("user_id", learner).order("id").throwOnError()).data;

const NOW = new Date("2026-03-10T12:00:00Z");
const hoursLater = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

test("a report is kept with its step, and with its note if there is one", async () => {
  expect(await reportProblem(learner, "m01-l1", "c1", "Two right answers")).toBe("ok");
  expect(await reportProblem(learner, "m01-l1", "g1", "")).toBe("ok");
  expect(await reports()).toEqual([
    { lesson_id: "m01-l1", step_id: "c1", note: "Two right answers", resolved_at: null },
    { lesson_id: "m01-l1", step_id: "g1", note: null, resolved_at: null },
  ]);
});

test("a step has one open report of a learner, also when two are sent at once, and a new one after it is resolved", async () => {
  const outcomes = await Promise.all([1, 2, 3].map(() => reportProblem(learner, "m01-l1", "c1", "", NOW)));
  expect(outcomes.sort()).toEqual(["ok", "open", "open"]);
  expect(await reports()).toHaveLength(1);
  await db.from("problem_reports").update({ resolved_at: NOW.toISOString() }).eq("user_id", learner).throwOnError();
  expect(await reportProblem(learner, "m01-l1", "c1", "", NOW)).toBe("ok");
});

test("a learner sends 10 reports in 24 hours at most, however they are sent, and another learner isn't held back", async () => {
  const steps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `g${n}`);
  const all = await Promise.allSettled(steps.map((step) => reportProblem(learner, "m01-check", step, "", NOW)));
  expect(all.filter(({ status }) => status === "fulfilled")).toHaveLength(10);
  for (const one of all) if (one.status === "rejected") expect(one.reason).toMatchObject({ code: "TOO_MANY_REPORTS" });
  expect(await reports()).toHaveLength(10);
  const other = await newUser();
  expect(await reportProblem(other, "m01-check", "g1", "", NOW)).toBe("ok");
  await db.auth.admin.deleteUser(other);
  await expect(reportProblem(learner, "m01-l1", "c1", "", hoursLater(23))).rejects.toMatchObject({ code: "TOO_MANY_REPORTS" });
  expect(await reportProblem(learner, "m01-l1", "c1", "", hoursLater(25))).toBe("ok");
});

test("nothing is kept for an unknown lesson or step, or a lesson that the learner can't open", async () => {
  await expect(reportProblem(learner, "m99-l1", "c1", "")).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(reportProblem(learner, "m01-l1", "zz", "")).rejects.toMatchObject({ code: "INVALID" });
  await expect(reportProblem(learner, "m02-l1", "c1", "")).rejects.toMatchObject({ code: "LOCKED" });
  expect(await reports()).toEqual([]);
  await givePremium(learner);
  await reportProblem(learner, "m02-l1", "c1", "");
  expect(await reports()).toHaveLength(1);
});
