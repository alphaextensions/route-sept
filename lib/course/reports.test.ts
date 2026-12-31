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

test("a report is kept with its step, and with its note if there is one", async () => {
  const stepId = "c1";
  await reportProblem(learner, "m01-l1", stepId, "Two right answers");
  await reportProblem(learner, "m01-l1", stepId, "");
  expect(await reports()).toEqual([
    { lesson_id: "m01-l1", step_id: stepId, note: "Two right answers", resolved_at: null },
    { lesson_id: "m01-l1", step_id: stepId, note: null, resolved_at: null },
  ]);
});

test("nothing is kept for an unknown lesson or step, or a lesson that the learner can't open", async () => {
  await expect(reportProblem(learner, "m99-l1", "c1", "")).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(reportProblem(learner, "m01-l1", "zz", "")).rejects.toMatchObject({ code: "INVALID" });
  await expect(reportProblem(learner, "m02-l1", "c1", "")).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(await reports()).toEqual([]);
  await givePremium(learner);
  await reportProblem(learner, "m02-l1", "c1", "");
  expect(await reports()).toHaveLength(1);
});
