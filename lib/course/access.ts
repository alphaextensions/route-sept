import "server-only";
import { databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { course, getLesson, getPaper, type Lesson, type Paper } from "./content";

/** When the learner's premium access ends. Null without access now: not started, expired or revoked. */
export async function premiumUntil(userId: string, now = new Date()): Promise<Date | null> {
  const { data, error } = await createAdminClient()
    .from("entitlements")
    .select("expires_at")
    .eq("user_id", userId)
    .eq("product", "course")
    .is("revoked_at", null)
    .lte("starts_at", now.toISOString())
    .gt("expires_at", now.toISOString())
    .order("expires_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ expires_at: string }>();
  if (error) throw databaseFault(error);
  return data && new Date(data.expires_at);
}

export async function hasPremium(userId: string, now = new Date()): Promise<boolean> {
  return (await premiumUntil(userId, now)) !== null;
}

const freeModules = new Set(course.modules.filter(({ free }) => free).map(({ id }) => id));

type LessonAccess = "ok" | "premium" | "missing";
/** For a lesson or a paper of a mock exam. "premium": it needs premium access. "missing": there is none, or it isn't written yet. */
export function accessTo(lessonId: string, premium: boolean): LessonAccess {
  const lesson = getLesson(lessonId);
  if (!lesson && !getPaper(lessonId)) return "missing";
  return premium || (lesson && freeModules.has(lesson.moduleId)) ? "ok" : "premium";
}
/** The same for a learner, whose premium is asked for only when it matters. */
export async function canOpen(userId: string, lessonId: string, now = new Date()): Promise<LessonAccess> {
  const access = accessTo(lessonId, false);
  return access === "premium" ? accessTo(lessonId, await hasPremium(userId, now)) : access;
}

/** The lesson or paper, for a learner who may open it. Otherwise NOT_FOUND, or LOCKED when it needs premium. */
export async function lessonOrThrow(userId: string, lessonId: string, now: Date): Promise<Lesson | Paper> {
  const access = await canOpen(userId, lessonId, now);
  if (access !== "ok") throw new AttemptError(access === "premium" ? "LOCKED" : "NOT_FOUND");
  return getLesson(lessonId) ?? getPaper(lessonId)!;
}
