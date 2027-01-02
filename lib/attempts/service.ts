import "server-only";
import { z } from "zod";
import { getExtraTime } from "@/lib/account/service";
import { refuseIfLevelPart, refuseUnlessLevelPart } from "@/lib/checks/service";
import { content, getItem } from "@/lib/content";
import { deal } from "@/lib/exam/deal";
import { noLevel, scoreOf } from "@/lib/exam/evidence";
import { estimateShort } from "@/lib/exam/score";
import { extraOf, withExtra } from "@/lib/exam/extra-time";
import { durationSeconds, itemIds } from "@/lib/exam/sets";
import type { Paper, SetKind } from "@/lib/exam/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { call, databaseFault, refuseUnlessOk } from "./database";
import { AttemptError, ServerFault } from "./errors";
import type { AnswerInput, AttemptResult, AttemptSummary, AttemptView, UnfinishedAttempt } from "./types";

// The admin client skips row level security, so every query and function call names the user.
// `now` is when the request was received; tests pass their own.

const LATE_ANSWERS_MS = 24 * 60 * 60 * 1000;
/** Far more than anyone can learn from in a day. It keeps one account from filling the database. */
const STARTS_PER_DAY = 20;
const RESULTS_PER_PAGE = 20;

/** Original option index per question id. */
type Choices = Record<string, number>;
export type Row = {
  id: string;
  paper: Paper;
  set_kind: SetKind;
  item_ids: string[];
  option_order: Record<string, number[]>;
  heard: string[];
  read_as_text: string[];
  current_index: number;
  started_at: string;
  deadline_at: string;
  finished_at: string | null;
  points: number | null;
  nclc: number | null;
  responses: { item_id: string; choice: number | null; correct: boolean; rev: number }[];
};
const COLUMNS =
  "id, paper, set_kind, item_ids, option_order, heard, read_as_text, current_index, started_at, deadline_at, finished_at, points, nclc, responses(item_id, choice, correct, rev)";

async function load(userId: string, id: string): Promise<Row | null> {
  if (!z.uuid().safeParse(id).success) return null;
  // One statement, so the attempt and its answers always belong together.
  const { data, error } = await createAdminClient()
    .from("attempts")
    .select(COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle<Row>();
  if (error) throw databaseFault(error);
  return data;
}

async function loadOrThrow(userId: string, id: string): Promise<Row> {
  const row = await load(userId, id);
  if (!row) throw new AttemptError("NOT_FOUND");
  return row;
}

export function itemOf(row: Row, id: string) {
  const item = getItem(row.paper, id);
  if (!item) throw new ServerFault("ITEM_NOT_IN_CONTENT");
  return item;
}

function choicesOf(row: Row): Choices {
  return Object.fromEntries(row.responses.flatMap(({ item_id, choice }) => (choice === null ? [] : [[item_id, choice]])));
}

/** Where the learner's choice was displayed, or null for a blank. */
function displayed(row: Row, choices: Choices, id: string): number | null {
  return id in choices ? row.option_order[id].indexOf(choices[id]) : null;
}

const displayedOptions = (row: Row, id: string) => row.option_order[id].map((original) => itemOf(row, id).options[original]);

function audioOf(row: Row, id: string): string {
  const item = itemOf(row, id);
  return "audio" in item ? `/${item.audio}` : "";
}

/** What there is to read, or null for a listening question. */
function textOf(row: Row, id: string): string | null {
  const item = itemOf(row, id);
  return "text" in item ? item.text : null;
}

/** The transcript, one line per turn, with the speaker named when there is more than one turn. */
export function scriptOf(row: Row, id: string): string {
  const item = itemOf(row, id);
  if (!("script" in item)) return "";
  const speaker = { F: "Elle : ", M: "Lui : " };
  return item.script.map(({ voice, text }) => (item.script.length > 1 ? speaker[voice] : "") + text).join("\n");
}

export function toView(row: Row, now: Date): AttemptView {
  const choices = choicesOf(row);
  return {
    status: "running",
    id: row.id,
    paper: row.paper,
    setKind: row.set_kind,
    deadlineAt: new Date(row.deadline_at).toISOString(),
    serverNow: now.toISOString(),
    currentIndex: row.current_index,
    questions: row.item_ids.map((id) => ({
      id,
      audio: audioOf(row, id),
      text: textOf(row, id),
      question: itemOf(row, id).question,
      options: displayedOptions(row, id),
      heard: row.heard.includes(id),
      position: displayed(row, choices, id),
      rev: row.responses.find(({ item_id }) => item_id === id)?.rev ?? 0,
    })),
  };
}

type FinishedRow = Pick<Row, "id" | "paper" | "set_kind" | "item_ids" | "read_as_text" | "finished_at" | "points" | "nclc"> & {
  responses: { choice: number | null; correct: boolean }[];
};
function toSummary(row: FinishedRow): AttemptSummary {
  const score = scoreOf(row);
  return {
    ...score,
    status: "finished",
    id: row.id,
    paper: row.paper,
    setKind: row.set_kind,
    finishedAt: new Date(row.finished_at!).toISOString(),
    points: row.points,
    // Also here, because attempts finished before this rule have one stored all the same.
    nclc: noLevel(score) ? null : row.nclc,
  };
}

export function toResult(row: Row): AttemptResult {
  const choices = choicesOf(row);
  const given = (Date.parse(row.deadline_at) - Date.parse(row.started_at)) / 1000;
  return {
    ...toSummary(row),
    extraTime: extraOf(durationSeconds(row.paper, row.set_kind), given),
    review: row.item_ids.map((id) => ({
      id,
      level: itemOf(row, id).level,
      audio: audioOf(row, id),
      text: textOf(row, id),
      question: itemOf(row, id).question,
      options: displayedOptions(row, id),
      chosen: displayed(row, choices, id),
      right: row.option_order[id].indexOf(0),
      why: itemOf(row, id).why,
      script: scriptOf(row, id),
      asText: row.read_as_text.includes(id),
    })),
  };
}

/** The answers that count, as the database functions take them: original option indexes and capped times. */
function toStore(row: Row, answers: AnswerInput[], now: Date) {
  if (answers.some(({ itemId }) => !row.item_ids.includes(itemId))) throw new AttemptError("INVALID");
  const received = now.getTime();
  const deadline = Date.parse(row.deadline_at);
  if (received > deadline + LATE_ANSWERS_MS) return [];
  return answers.flatMap(({ itemId, position, answeredAt, rev }) => {
    const answered = Math.min(Math.max(Date.parse(answeredAt), 0), received); // the database has no year 0
    if (answered > deadline) return [];
    return {
      item_id: itemId,
      choice: position === null ? null : row.option_order[itemId][position],
      answered_at: new Date(answered).toISOString(),
      rev,
    };
  });
}

/**
 * Safe to repeat: a second call with the same id returns the attempt the first one made. The browser makes
 * up the id of a short test; a level attempt has the one its learner's open initial test gave it.
 */
export async function startAttempt(
  userId: string,
  { id, paper, setKind }: { id: string; paper: "L"; setKind: "short" } | { id: string; paper: Paper; setKind: "level" },
  now = new Date(),
): Promise<AttemptView> {
  if (setKind === "level") await refuseUnlessLevelPart(userId, id, paper);
  else await refuseIfLevelPart(userId, id);
  const ids = itemIds(paper, setKind);
  const seconds = withExtra(durationSeconds(paper, setKind), await getExtraTime(userId));
  const outcome: "ok" | "too many" = await call("start_attempt", {
    p_user: userId,
    p_attempt: id,
    p_paper: paper,
    p_set_kind: setKind,
    p_content_version: content.version,
    p_item_ids: ids,
    p_option_order: deal(ids),
    p_now: now.toISOString(),
    p_deadline: new Date(now.getTime() + seconds * 1000).toISOString(),
    p_limit: STARTS_PER_DAY,
  });
  if (outcome === "too many") throw new AttemptError("TOO_MANY_TESTS");
  const row = await loadOrThrow(userId, id);
  if (row.finished_at) throw new AttemptError("ALREADY_FINISHED");
  return toView(row, now);
}

/** Null when the attempt doesn't exist or belongs to someone else. Never closes an expired attempt. */
export async function getAttempt(userId: string, id: string, now = new Date()): Promise<AttemptView | AttemptResult | null> {
  const row = await load(userId, id);
  if (!row) return null;
  return row.finished_at ? toResult(row) : toView(row, now);
}

/** Answers that come too late are dropped without an error, so the browser can stop sending them. */
export async function saveAnswers(
  userId: string,
  id: string,
  answers: AnswerInput[],
  currentIndex: number,
  now = new Date(),
): Promise<void> {
  const row = await loadOrThrow(userId, id);
  if (currentIndex >= row.item_ids.length) throw new AttemptError("INVALID");
  refuseUnlessOk(
    await call("save_answers", {
      p_user: userId,
      p_attempt: id,
      p_answers: toStore(row, answers, now),
      p_index: currentIndex,
    }),
  );
}

/** Marks a recording as played. When it failed to play, returns its transcript instead, and only after that is recorded. */
export async function markHeard(userId: string, id: string, itemId: string, failed: boolean): Promise<{ script?: string }> {
  const row = await loadOrThrow(userId, id);
  if (!row.item_ids.includes(itemId)) throw new AttemptError("INVALID");
  refuseUnlessOk(await call("mark_heard", { p_user: userId, p_attempt: id, p_item: itemId, p_failed: failed }));
  if (!failed) return {};
  console.warn("Recording failed to play:", row.id, itemId);
  return { script: scriptOf(row, itemId) };
}

/**
 * Safe to repeat: once finished, every call returns the first result. `readAsText`: the recordings that failed on the
 * device, as their own reports may not have come through. It only adds to what is recorded, and leaving one out removes nothing.
 */
export async function finishAttempt(
  userId: string,
  id: string,
  answers: AnswerInput[],
  now = new Date(),
  readAsText: string[] = [],
): Promise<AttemptResult> {
  const row = await loadOrThrow(userId, id);
  if (row.finished_at) return toResult(row);

  if (readAsText.some((itemId) => !row.item_ids.includes(itemId))) throw new AttemptError("INVALID");
  const lastAnswers = toStore(row, answers, now);
  for (const itemId of new Set(readAsText)) {
    if (row.read_as_text.includes(itemId)) continue;
    const outcome = await call("mark_heard", { p_user: userId, p_attempt: id, p_item: itemId, p_failed: true });
    // Another request finished it meanwhile: below, that result is returned.
    if (outcome === "finished") break;
    refuseUnlessOk(outcome);
  }
  // The score is worked out here but the answers are merged there, so the database closes the
  // attempt only when the score belongs to exactly what it holds. If not, score that and ask again.
  // More than two rounds are needed only when other requests change answers in between.
  let choices = choicesOf(row);
  const asText = new Set([...row.read_as_text, ...readAsText]).size;
  for (let round = 0; round < 10; round++) {
    const marked = row.item_ids.map((itemId) => ({ level: itemOf(row, itemId).level, correct: choices[itemId] === 0 }));
    const evidence = { answered: Object.keys(choices).length, total: row.item_ids.length, asText };
    // A learner may read their own row, so a level that isn't given isn't stored. Six questions are always too few for one.
    const nclc = row.set_kind === "level" || noLevel(evidence) ? null : estimateShort(marked);
    const outcome: { closed: true } | { closed: false; choices: Choices } | null = await call("finish_attempt", {
      p_user: userId,
      p_attempt: id,
      p_answers: lastAnswers,
      p_now: now.toISOString(),
      p_scored: choices,
      p_nclc: nclc,
    });
    if (!outcome) throw new AttemptError("NOT_FOUND");
    if (outcome.closed) return toResult(await loadOrThrow(userId, id));
    choices = outcome.choices;
  }
  throw new ServerFault("ANSWERS_KEPT_CHANGING");
}

/** One page of finished attempts, newest first, without those of the initial test. `more`: whether there are older ones. */
export async function listResults(userId: string, page = 1): Promise<{ results: AttemptSummary[]; more: boolean }> {
  const from = (page - 1) * RESULTS_PER_PAGE;
  const { data, error } = await createAdminClient()
    .from("attempts")
    .select("id, paper, set_kind, item_ids, read_as_text, finished_at, points, nclc, responses(choice, correct)")
    .eq("user_id", userId)
    .neq("set_kind", "level")
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .order("id") // so that two of the same moment keep their places from page to page
    .range(from, from + RESULTS_PER_PAGE) // one too many, to know whether there are more
    .overrideTypes<FinishedRow[], { merge: false }>();
  if (error) throw databaseFault(error);
  return { results: data.slice(0, RESULTS_PER_PAGE).map(toSummary), more: data.length > RESULTS_PER_PAGE };
}

/** Closes an attempt with the saved answers. It is dated by its deadline, because that is when the test ended. */
const scoreSaved = (userId: string, id: string, deadline: string) => finishAttempt(userId, id, [], new Date(deadline));

/** Scores an attempt whose time is up without waiting for more answers. Safe to repeat. */
export async function scoreExpired(userId: string, id: string, now = new Date()): Promise<void> {
  const row = await loadOrThrow(userId, id);
  if (now.getTime() <= Date.parse(row.deadline_at)) throw new AttemptError("INVALID");
  await scoreSaved(userId, id, row.deadline_at);
}

/**
 * Attempts without a result, newest first, without those of the initial test, which has its own page.
 * Those too old to take answers are scored on the way, so they are left out, unless that fails: then the
 * others still go on.
 */
export async function settleUnfinished(userId: string, now = new Date()): Promise<UnfinishedAttempt[]> {
  const { data, error } = await createAdminClient()
    .from("attempts")
    .select("id, started_at, deadline_at")
    .eq("user_id", userId)
    .neq("set_kind", "level")
    .is("finished_at", null)
    .order("started_at", { ascending: false })
    .overrideTypes<{ id: string; started_at: string; deadline_at: string }[], { merge: false }>();
  if (error) throw databaseFault(error);
  const attempts = await Promise.all(
    data.map(async ({ id, started_at, deadline_at }): Promise<UnfinishedAttempt | null> => {
      const deadline = Date.parse(deadline_at);
      const attempt = {
        id,
        startedAt: new Date(started_at).toISOString(),
        deadlineAt: new Date(deadline).toISOString(),
        scoredAfter: new Date(deadline + LATE_ANSWERS_MS).toISOString(),
      };
      if (now.getTime() <= deadline) return { ...attempt, state: "running" };
      if (now.getTime() <= deadline + LATE_ANSWERS_MS) return { ...attempt, state: "waiting" };
      try {
        await scoreSaved(userId, id, deadline_at);
        return null;
      } catch (error) {
        console.error("Attempt could not be scored:", id, error instanceof ServerFault ? error.code : (error as Error).name);
        return { ...attempt, state: "failed" };
      }
    }),
  );
  return attempts.filter((attempt) => attempt !== null);
}
