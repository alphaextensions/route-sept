import "server-only";
import { isMarked, isTask } from "@/content/course/steps";
import { call, databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import type { DraftInput } from "@/lib/checks/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { lessonOrThrow } from "./access";
import { getPaper } from "./content";
import { AS_TEXT, isReserved, restartPaper, type AsText } from "./weak-spots-store";
import { readVersionId } from "./versions";

// The admin client skips row level security, so every query and function call names the user.

/**
 * By step id. `tries` counts from 1; `right` says whether the last of them was. For a writing or speaking task `right`
 * means that it was done, and wrong that it was skipped. These never count toward a result.
 */
export type Answers = Record<string, { right: boolean; tries: number }>;
/** What a device knows about the run it is in. */
export type StepInput = { run: number; step: number; answers: Answers; done: boolean; /** As in `Progress`. */ asText?: string[] };
export type Progress = {
  /** Goes up each time the learner starts the lesson again. `step` and `answers` are of this run only. */
  run: number;
  /** The furthest position in the lesson's steps. Past the end when the lesson got shorter since, so keep it within. */
  step: number;
  answers: Answers;
  /** In a listening paper of a mock exam: the questions whose recording was read as text in this run, if any. Papers saved before this was noted count as heard. */
  asText?: string[];
  /** This run's result, to show when it ends: marked steps right first time, and all marked steps. Null until it is done. */
  runFirstRight: number | null;
  runMarked: number | null;
  /** The best run's result, to show everywhere else and to decide if a checkpoint is passed. Null until `doneAt`. */
  firstRight: number | null;
  marked: number | null;
  /** When the lesson was done for the first time. */
  doneAt: string | null;
};
/** The learner's text in a writing step. `rev` goes up with every change, on whichever device; `writer` is the device. */
export type Work = { body: string; rev: number; writer: string };

type Row = {
  run: number;
  step: number;
  answers: Answers & { [AS_TEXT]?: AsText };
  run_first_right: number | null;
  run_marked: number | null;
  first_right: number | null;
  marked: number | null;
  done_at: string | null;
};
const COLUMNS = "run, step, answers, run_first_right, run_marked, first_right, marked, done_at";

/** Without what else is kept beside the answers: see weak-spots-store.ts. */
const plain = (answers: Answers): Answers => Object.fromEntries(Object.entries(answers).flatMap(([id, { right, tries }]) => (isReserved(id) ? [] : [[id, { right, tries }]])));
const progressOf = ({ run, step, answers, run_first_right, run_marked, first_right, marked, done_at }: Row): Progress => ({
  run,
  step,
  answers: plain(answers),
  ...(answers[AS_TEXT] && { asText: answers[AS_TEXT].ids }),
  runFirstRight: run_first_right,
  runMarked: run_marked,
  firstRight: first_right,
  marked,
  doneAt: done_at && new Date(done_at).toISOString(),
});

/** Every lesson the learner has begun, by lesson id. */
export async function getProgress(userId: string): Promise<Map<string, Progress>> {
  const { data, error } = await createAdminClient()
    .from("lesson_progress")
    .select(`lesson_id, ${COLUMNS}`)
    .eq("user_id", userId)
    .overrideTypes<(Row & { lesson_id: string })[], { merge: false }>();
  if (error) throw databaseFault(error);
  return new Map(data.map((row) => [row.lesson_id, progressOf(row)]));
}

/** One lesson, or null when the learner hasn't begun it. */
export async function getLessonProgress(userId: string, lessonId: string): Promise<Progress | null> {
  const { data, error } = await createAdminClient()
    .from("lesson_progress")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("lesson_id", lessonId)
    .maybeSingle<Row>();
  if (error) throw databaseFault(error);
  return data && progressOf(data);
}

/**
 * Merges what a device knows into the learner's progress: the furthest step and the better of two answers are kept, so
 * a late or repeated save does no harm. One from a run before the current one changes nothing: the learner has started
 * again on another device, which the page sees by the `run` it gets back. `today` is the learner's day, YYYY-MM-DD: the
 * phrases of a lesson finished now come up for review the day after. Answers to steps that the lesson doesn't have any more are left out.
 */
export async function saveStep(
  userId: string,
  lessonId: string,
  { run, step, answers, done, asText = [] }: StepInput,
  today: string,
  now = new Date(),
): Promise<Progress> {
  const { steps, phrases } = await lessonOrThrow(userId, lessonId, now);
  const marked = steps.filter(isMarked).map(({ id }) => id);
  const kept = steps.filter((step) => isMarked(step) || isTask(step)).map(({ id }) => id);
  const read = getPaper(lessonId) ? steps.filter(({ id, type }) => type === "listen" && asText.includes(id)).map(({ id }) => id) : [];
  const row: Row | null = await call("save_lesson", {
    p_user: userId,
    p_lesson: lessonId,
    p_run: run,
    p_step: Math.min(step, steps.length),
    p_answers: {
      ...Object.fromEntries(kept.filter((id) => Object.hasOwn(answers, id)).map((id) => [id, answers[id]])),
      // The database takes only what looks like an answer, and of two wrong ones it keeps the one with more tries: here, with more texts.
      ...(read.length > 0 && { [AS_TEXT]: { right: false, tries: read.length, ids: read } satisfies AsText }),
    },
    p_done: done,
    p_marked: marked,
    p_phrases: phrases,
    p_today: today,
    p_now: now.toISOString(),
  });
  if (!row) throw new AttemptError("INVALID"); // A run that hasn't begun.
  return progressOf(row);
}

/**
 * Starts the lesson again after the run `run`, with no answers. The date it was done and the best result stay.
 * Asked for twice, also on two devices, it starts one new run. Returns the run that goes on now.
 */
export async function restartLesson(userId: string, lessonId: string, run: number, now = new Date()): Promise<Progress> {
  const { steps } = await lessonOrThrow(userId, lessonId, now);
  // Its mistakes stay to practise until the new sitting ends. The call below then finds the new run begun, and returns it.
  if (getPaper(lessonId) && steps.some(isMarked)) await restartPaper(userId, lessonId, run, now);
  const row: Row | null = await call("restart_lesson", {
    p_user: userId,
    p_lesson: lessonId,
    p_run: run,
    p_now: now.toISOString(),
  });
  if (!row) throw new AttemptError("NOT_FOUND");
  return progressOf(row);
}

/**
 * Keeps the text, unless it is an old one or another device's newer text would be lost. Returns the text that is kept.
 * `conflict`: that is another device's, and this one was not stored. The page then lets the learner choose; to keep
 * this one after all, it saves again with the kept text's `rev` as `base`.
 */
export async function saveWork(
  userId: string,
  lessonId: string,
  stepId: string,
  { body, rev, base, writer }: DraftInput,
  now = new Date(),
): Promise<Work & { conflict: boolean }> {
  const { steps } = await lessonOrThrow(userId, lessonId, now);
  const { step, run } = readVersionId(stepId);
  if (!steps.some(({ id, type }) => type === "write" && id === step)) throw new AttemptError("INVALID");
  // A later sitting is in the name only when it has begun.
  if (run > 1 && run > ((await getLessonProgress(userId, lessonId))?.run ?? 0)) throw new AttemptError("INVALID");
  return call("save_lesson_work", {
    p_user: userId,
    p_lesson: lessonId,
    p_step: stepId,
    p_body: body,
    p_rev: rev,
    p_base: base,
    p_writer: writer,
    p_now: now.toISOString(),
  });
}

/** Null when nothing is saved yet. The text is the learner's own, so it needs no access to the lesson. */
export async function getWork(userId: string, lessonId: string, stepId: string): Promise<Work | null> {
  const { data, error } = await createAdminClient()
    .from("lesson_work")
    .select("body, rev, writer")
    .eq("user_id", userId)
    .eq("lesson_id", lessonId)
    .eq("step_id", stepId)
    .maybeSingle<Work>();
  if (error) throw databaseFault(error);
  return data;
}

/** Every text of the lesson that is saved, by writing step. */
export async function getWorks(userId: string, lessonId: string): Promise<Record<string, Work>> {
  const { data, error } = await createAdminClient()
    .from("lesson_work")
    .select("step_id, body, rev, writer")
    .eq("user_id", userId)
    .eq("lesson_id", lessonId)
    .overrideTypes<(Work & { step_id: string })[], { merge: false }>();
  if (error) throw databaseFault(error);
  return Object.fromEntries(data.map(({ step_id, body, rev, writer }) => [step_id, { body, rev, writer }]));
}
