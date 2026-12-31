import "server-only";
import { call } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { lessonOrThrow } from "./access";

const REPORTS_PER_DAY = 10;

/**
 * Keeps a learner's report that something in a step is wrong, for staff to read. The note may be empty.
 * "open": the learner has reported this step before and staff haven't dealt with it yet, so nothing new is kept.
 */
export async function reportProblem(userId: string, lessonId: string, stepId: string, note: string, now = new Date()): Promise<"ok" | "open"> {
  const { steps } = await lessonOrThrow(userId, lessonId, now);
  if (!steps.some(({ id }) => id === stepId)) throw new AttemptError("INVALID");
  const outcome: "ok" | "open" | "too many" = await call("report_problem", {
    p_user: userId,
    p_lesson: lessonId,
    p_step: stepId,
    p_note: note || null,
    p_now: now.toISOString(),
    p_limit: REPORTS_PER_DAY,
  });
  if (outcome === "too many") throw new AttemptError("TOO_MANY_REPORTS");
  return outcome;
}
