import "server-only";
import { databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { canOpen } from "./access";
import { getLesson } from "./content";

/** Keeps a learner's report that something in a step is wrong, for staff to read. The note may be empty. */
export async function reportProblem(userId: string, lessonId: string, stepId: string, note: string, now = new Date()): Promise<void> {
  if ((await canOpen(userId, lessonId, now)) !== "ok") throw new AttemptError("NOT_FOUND");
  if (!getLesson(lessonId)!.steps.some(({ id }) => id === stepId)) throw new AttemptError("INVALID");
  const { error } = await createAdminClient()
    .from("problem_reports")
    .insert({ user_id: userId, lesson_id: lessonId, step_id: stepId, note: note || null, created_at: now.toISOString() });
  if (error) throw databaseFault(error);
}
