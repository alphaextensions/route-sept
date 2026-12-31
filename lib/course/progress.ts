import "server-only";
import { isMarked } from "@/content/course/steps";
import { call, databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { canOpen } from "./access";
import { getLesson, type Lesson } from "./content";

// The admin client skips row level security, so every query and function call names the user.

/** By step id. `tries` counts from 1; `right` says whether the last of them was. */
export type Answers = Record<string, { right: boolean; tries: number }>;
export type Progress = {
  /** The furthest place reached in the lesson's steps. It can be past the end when the lesson got shorter since. */
  step: number;
  answers: Answers;
  /** Marked steps right first time, and all marked steps. Null until the lesson is done. */
  firstRight: number | null;
  marked: number | null;
  doneAt: string | null;
};
/** The learner's text in a writing step. `rev` goes up with every change. */
export type Work = { body: string; rev: number };

type Row = { step: number; answers: Answers; first_right: number | null; marked: number | null; done_at: string | null };

const progressOf = ({ step, answers, first_right, marked, done_at }: Row): Progress => ({
  step,
  answers,
  firstRight: first_right,
  marked,
  doneAt: done_at && new Date(done_at).toISOString(),
});

/** Every lesson the learner has begun, by lesson id. */
export async function getProgress(userId: string): Promise<Map<string, Progress>> {
  const { data, error } = await createAdminClient()
    .from("lesson_progress")
    .select("lesson_id, step, answers, first_right, marked, done_at")
    .eq("user_id", userId)
    .overrideTypes<(Row & { lesson_id: string })[], { merge: false }>();
  if (error) throw databaseFault(error);
  return new Map(data.map((row) => [row.lesson_id, progressOf(row)]));
}

async function lessonOrThrow(userId: string, lessonId: string, now: Date): Promise<Lesson> {
  const lesson = (await canOpen(userId, lessonId, now)) === "ok" && getLesson(lessonId);
  if (!lesson) throw new AttemptError("NOT_FOUND");
  return lesson;
}

/**
 * Merges what a device knows into the learner's progress: the furthest step and the better of two answers are kept, so
 * a late or repeated save does no harm. `today` is the learner's day, YYYY-MM-DD: the phrases of a lesson finished now
 * come up for review the day after. Answers to steps that the lesson doesn't have any more are left out.
 */
export async function saveStep(
  userId: string,
  lessonId: string,
  { step, answers, done }: { step: number; answers: Answers; done: boolean },
  today: string,
  now = new Date(),
): Promise<Progress> {
  const { steps, phrases } = await lessonOrThrow(userId, lessonId, now);
  const marked = steps.filter(isMarked).map(({ id }) => id);
  return progressOf(
    await call("save_lesson", {
      p_user: userId,
      p_lesson: lessonId,
      p_step: Math.min(step, steps.length),
      p_answers: Object.fromEntries(marked.filter((id) => Object.hasOwn(answers, id)).map((id) => [id, answers[id]])),
      p_done: done,
      p_marked: marked,
      p_phrases: phrases,
      p_today: today,
      p_now: now.toISOString(),
    }),
  );
}

/** Keeps the text with the highest revision, and returns the one that is kept. */
export async function saveWork(
  userId: string,
  lessonId: string,
  stepId: string,
  body: string,
  rev: number,
  now = new Date(),
): Promise<Work> {
  const { steps } = await lessonOrThrow(userId, lessonId, now);
  if (!steps.some(({ id, type }) => id === stepId && type === "write")) throw new AttemptError("INVALID");
  return call("save_lesson_work", {
    p_user: userId,
    p_lesson: lessonId,
    p_step: stepId,
    p_body: body,
    p_rev: rev,
    p_now: now.toISOString(),
  });
}

/** Null when nothing is saved yet. The text is the learner's own, so it needs no access to the lesson. */
export async function getWork(userId: string, lessonId: string, stepId: string): Promise<Work | null> {
  const { data, error } = await createAdminClient()
    .from("lesson_work")
    .select("body, rev")
    .eq("user_id", userId)
    .eq("lesson_id", lessonId)
    .eq("step_id", stepId)
    .maybeSingle<Work>();
  if (error) throw databaseFault(error);
  return data;
}
