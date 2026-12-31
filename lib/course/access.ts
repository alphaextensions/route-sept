import "server-only";
import { databaseFault } from "@/lib/attempts/database";
import { createAdminClient } from "@/lib/supabase/admin";
import { course, getLesson } from "./content";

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

/** "premium": the learner needs premium access. "missing": there is no such lesson, or it isn't written yet. */
export async function canOpen(userId: string, lessonId: string, now = new Date()): Promise<"ok" | "premium" | "missing"> {
  const lesson = getLesson(lessonId);
  if (!lesson) return "missing";
  return freeModules.has(lesson.moduleId) || (await hasPremium(userId, now)) ? "ok" : "premium";
}
