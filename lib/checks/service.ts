import "server-only";
import { z } from "zod";
import { call, databaseFault, refuseUnlessOk } from "@/lib/attempts/database";
import { AttemptError, ServerFault } from "@/lib/attempts/errors";
import { noLevel, scoreOf, type Score } from "@/lib/exam/evidence";
import type { Speech } from "@/lib/exam/speech";
import type { Paper } from "@/lib/exam/types";
import { countWords } from "@/lib/exam/words";
import { createAdminClient } from "@/lib/supabase/admin";
import { PARTS, type Check, type Draft, type DraftInput, type Part, type SpeakingInput } from "./types";

// The admin client skips row level security, so every query and function call names the user.
// A part that is done never opens again, so a write may check the current part first and store afterwards.

/** The writing part's task. */
export const WRITING_TASK = "A1";
const UNIQUE_VIOLATION = "23505";

type Row = {
  id: string;
  listening_id: string;
  reading_id: string;
  speaking_skipped: boolean | null;
  speaking: { i3: Speech | null; t1: Speech | null } | null;
  started_at: string;
  finished_at: string | null;
  submissions: { body: string } | null;
};
const COLUMNS = "id, listening_id, reading_id, speaking_skipped, speaking, started_at, finished_at, submissions(body)";

const checksOf = (userId: string) => createAdminClient().from("checks").select(COLUMNS).eq("user_id", userId);

function speakingOf({ speaking_skipped, speaking }: Row): SpeakingInput | null {
  if (speaking_skipped === null) return null;
  return speaking_skipped ? { skipped: true } : { skipped: false, i3: speaking?.i3 ?? null, t1: speaking?.t1 ?? null };
}

/** Runs a query of `checksOf` and adds the state of the two attempts. */
async function read(userId: string, query: ReturnType<typeof checksOf>, now = new Date()): Promise<Check | null> {
  const { data: row, error } = await query.maybeSingle<Row>();
  if (error) throw databaseFault(error);
  if (!row) return null;

  const { data: attempts, error: attemptsError } = await createAdminClient()
    .from("attempts")
    .select("id, finished_at, deadline_at, item_ids, read_as_text, responses(choice, correct)")
    .eq("user_id", userId)
    .in("id", [row.listening_id, row.reading_id])
    .overrideTypes<
      (Parameters<typeof scoreOf>[0] & { id: string; finished_at: string | null; deadline_at: string })[],
      { merge: false }
    >();
  if (attemptsError) throw databaseFault(attemptsError);
  const attemptOf = (id: string) => attempts.find((attempt) => attempt.id === id);
  const scoreIn = (id: string) => {
    const attempt = attemptOf(id);
    return attempt?.finished_at ? scoreOf(attempt) : null;
  };
  const scores = { listening: scoreIn(row.listening_id), reading: scoreIn(row.reading_id) };
  const rightIn = (score: Score | null) => (score && !noLevel(score) ? score.correct : null);

  const listening = { attemptId: row.listening_id, right: rightIn(scores.listening) };
  const reading = { attemptId: row.reading_id, right: rightIn(scores.reading) };
  const writing = row.submissions && { text: row.submissions.body };
  const speaking = speakingOf(row);
  const done = { listening: !!scores.listening, reading: !!scores.reading, writing: !!writing, speaking: !!speaking };
  const current = row.finished_at ? null : (PARTS.find((part) => !done[part]) ?? null);
  const attempt = current === "listening" || current === "reading" ? attemptOf({ listening, reading }[current].attemptId) : undefined;
  return {
    id: row.id,
    startedAt: new Date(row.started_at).toISOString(),
    finishedAt: row.finished_at && new Date(row.finished_at).toISOString(),
    current,
    running: !!attempt,
    outOfTime: !!attempt && now.getTime() > Date.parse(attempt.deadline_at),
    listening,
    reading,
    scores,
    writing,
    speaking,
  };
}

const openCheck = (userId: string) => read(userId, checksOf(userId).is("finished_at", null));

async function checkOrThrow(userId: string, id: string): Promise<Check> {
  const check = z.uuid().safeParse(id).success ? await read(userId, checksOf(userId).eq("id", id)) : null;
  if (!check) throw new AttemptError("NOT_FOUND");
  return check;
}

/** Refuses a part already done and one whose turn hasn't come. */
function refuseUnlessCurrent({ current }: Check, part: Part) {
  if (current === part) return;
  const done = current === null || PARTS.indexOf(part) < PARTS.indexOf(current);
  throw new AttemptError(done ? "ALREADY_FINISHED" : "INVALID");
}

/** Refuses a level attempt unless the learner's open test gave it this id and has come to that part. */
export async function refuseUnlessLevelPart(userId: string, attemptId: string, paper: Paper): Promise<void> {
  const check = await openCheck(userId);
  const part = paper === "L" ? "listening" : "reading";
  if (check?.[part].attemptId !== attemptId) throw new AttemptError("NOT_FOUND");
  refuseUnlessCurrent(check, part);
}

/** Refuses a short test under an id that one of the learner's initial tests gave to a part, which would then never open. */
export async function refuseIfLevelPart(userId: string, attemptId: string): Promise<void> {
  if (!z.uuid().safeParse(attemptId).success) throw new AttemptError("NOT_FOUND");
  const { data, error } = await createAdminClient()
    .from("checks")
    .select("id")
    .eq("user_id", userId)
    .or(`listening_id.eq.${attemptId},reading_id.eq.${attemptId}`)
    .limit(1);
  if (error) throw databaseFault(error);
  if (data.length) throw new AttemptError("NOT_FOUND");
}

/** The open test, or a new one. */
export async function beginCheck(userId: string, now = new Date()): Promise<Check> {
  const open = await openCheck(userId);
  if (open) return open;
  const db = createAdminClient();
  // A new test starts with an empty page. Deleted first, so that a failure in between leaves no old text in it.
  const { error: draftError } = await db.from("drafts").delete().eq("user_id", userId).eq("task_id", WRITING_TASK);
  if (draftError) throw databaseFault(draftError);
  const { error } = await db.from("checks").insert({ user_id: userId, started_at: now.toISOString() });
  // Another request may have begun one at the same moment: then that is the open test.
  if (error && error.code !== UNIQUE_VIOLATION) throw databaseFault(error);
  const begun = await openCheck(userId);
  if (!begun) throw new ServerFault("NO_OPEN_CHECK");
  return begun;
}

/** The open test, else the last finished one. */
export async function latestCheck(userId: string, now = new Date()): Promise<Check | null> {
  return read(userId, checksOf(userId).order("finished_at", { ascending: false, nullsFirst: true }).limit(1), now);
}

export async function latestFinishedCheck(userId: string): Promise<Check | null> {
  return read(userId, checksOf(userId).not("finished_at", "is", null).order("finished_at", { ascending: false }).limit(1));
}

const NO_DRAFT: Draft = { text: "", rev: 0, writer: null };
async function readDraft(userId: string): Promise<Draft> {
  const { data, error } = await createAdminClient()
    .from("drafts")
    .select("text:body, rev, writer")
    .eq("user_id", userId)
    .eq("task_id", WRITING_TASK)
    .maybeSingle<Draft>();
  if (error) throw databaseFault(error);
  return data ?? NO_DRAFT;
}

/** Empty when there is none, and whenever writing isn't the current part. */
export async function getDraft(userId: string, checkId: string): Promise<Draft> {
  const { current } = await checkOrThrow(userId, checkId);
  return current === "writing" ? readDraft(userId) : NO_DRAFT;
}

/** The same for a page that is open already: refused when writing isn't the current part any more. */
export async function openDraft(userId: string, checkId: string): Promise<Draft> {
  refuseUnlessCurrent(await checkOrThrow(userId, checkId), "writing");
  return readDraft(userId);
}

/** Keeps the text, unless it is an old one or another device's newer text would be lost. Returns the draft as it is now. */
export async function saveDraft(
  userId: string,
  checkId: string,
  { body, rev, base, writer }: DraftInput,
  now = new Date(),
): Promise<Draft> {
  refuseUnlessCurrent(await checkOrThrow(userId, checkId), "writing");
  const { outcome, ...draft }: { outcome: "ok" | "finished" | "missing" } & Draft = await call("save_check_draft", {
    p_user: userId,
    p_check: checkId,
    p_task: WRITING_TASK,
    p_body: body,
    p_rev: rev,
    p_base: base,
    p_writer: writer,
    p_now: now.toISOString(),
  });
  refuseUnlessOk(outcome);
  return draft;
}

/** Locks the text. The first one submitted is kept. */
export async function submitWriting(userId: string, checkId: string, body: string, now = new Date()): Promise<void> {
  refuseUnlessCurrent(await checkOrThrow(userId, checkId), "writing");
  refuseUnlessOk(
    await call("submit_check_writing", {
      p_user: userId,
      p_check: checkId,
      p_task: WRITING_TASK,
      p_body: body,
      p_words: countWords(body),
      p_now: now.toISOString(),
    }),
  );
}

/** Finishes the test. The first call is kept. */
export async function finishSpeaking(userId: string, checkId: string, input: SpeakingInput, now = new Date()): Promise<void> {
  refuseUnlessCurrent(await checkOrThrow(userId, checkId), "speaking");
  const { data, error } = await createAdminClient()
    .from("checks")
    .update({
      speaking_skipped: input.skipped,
      speaking: input.skipped ? null : { i3: input.i3, t1: input.t1 },
      finished_at: now.toISOString(),
    })
    .eq("id", checkId)
    .eq("user_id", userId)
    .is("speaking_skipped", null)
    .select("id");
  if (error) throw databaseFault(error);
  if (!data.length) throw new AttemptError("ALREADY_FINISHED");
}
