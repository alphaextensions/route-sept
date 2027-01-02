import "server-only";
import { createHmac } from "node:crypto";
import { databaseFault } from "@/lib/attempts/database";
import { AttemptError, ServerFault } from "@/lib/attempts/errors";
import type { Step } from "@/content/course/steps";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { siteDay } from "@/lib/site-time";
import { hasPremium } from "./access";
import { shuffled } from "./answers";
import { getPaper } from "./content";
import { byThird } from "./mocks";
import { kindOf, markAfter, TIMES_RIGHT, type DrillMark, type Mistake } from "./weak-spots";

// A mistake is a wrong answer in the last finished sitting of a paper, so it needs no table of its own: how it went in the drills stands
// beside it, in the same row. `save_lesson` changes nothing in a paper that has ended. While the paper is taken again, the mistakes of the
// sitting before stand under a key of their own among the new answers, which `save_lesson` leaves alone; once the new sitting ends, its answers count.
// A question without an answer is no mistake: the learner may never have seen it.

/** `at`: when the paper ended. Kept here from the first drill on, as the row's own time moves then. */
type Stored = { right: boolean; tries: number; drill?: { day: string | null; right: number; at: string } };
type Answers = Record<string, Stored>;
/** No step can have an id like these. */
export const BEFORE = "_before";
/** In a listening paper: the questions of this sitting whose recording was read as text. A wrong answer there is still a mistake to practise. */
export const AS_TEXT = "_as_text";
export type AsText = { right: false; tries: number; ids: string[] };
export const isReserved = (id: string) => id.startsWith("_");
type Row = { lesson_id: string; run: number; run_marked: number | null; answers: Answers & { [BEFORE]?: Answers }; updated_at: string };
const COLUMNS = "lesson_id, run, run_marked, answers, updated_at";
/** The answers of the last finished sitting. */
const lastOf = ({ run_marked, answers }: Row): Answers => (run_marked !== null ? answers : (answers[BEFORE] ?? {}));
type Question = Extract<Step, { type: "listen" | "read" }>;

const markOf = ({ drill }: Stored): DrillMark | null => (drill?.day ? { day: drill.day, right: drill.right } : null);
const isQuestion = (step: Step | undefined): step is Question => step?.type === "listen" || step?.type === "read";

function mistakesIn(row: Row): Mistake[] {
  const answers = lastOf(row);
  const paper = getPaper(row.lesson_id);
  if (!paper || (paper.skill !== "listening" && paper.skill !== "reading")) return [];
  const { steps, skill } = paper;
  const thirds = byThird(steps, {});
  return steps.flatMap((step, place) => {
    const answer = answers[step.id];
    if (!isQuestion(step) || !answer || answer.right) return [];
    const third = thirds.findIndex(({ last }) => place < last) as Mistake["third"];
    return [{ paper: paper.id, step: step.id, place, skill, third, kind: kindOf(step), at: answer.drill?.at ?? row.updated_at, mark: markOf(answer) }];
  });
}

const rowsOf = (userId: string) => createAdminClient().from("lesson_progress").select(COLUMNS).eq("user_id", userId);
async function rowOf(userId: string, paper: string): Promise<Row | null> {
  const { data, error } = await rowsOf(userId).eq("lesson_id", paper).maybeSingle<Row>();
  if (error) throw databaseFault(error);
  return data;
}
/** Writes the row unless another request has written it since it was read. Says whether it did. */
async function change(userId: string, row: Row, now: Date, changes: object): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("lesson_progress")
    .update({ ...changes, updated_at: new Date(Math.max(now.getTime(), Date.parse(row.updated_at) + 1)).toISOString() })
    .eq("user_id", userId)
    .eq("lesson_id", row.lesson_id)
    .eq("run", row.run)
    .eq("updated_at", row.updated_at)
    .select("lesson_id");
  if (error) throw databaseFault(error);
  return data.length > 0;
}
/** The wrong answers alone, each with how it went in the drills and when its paper ended. */
const wrongOf = (row: Row): Answers =>
  Object.fromEntries(
    Object.entries(lastOf(row)).flatMap(([id, { right, tries, drill }]) =>
      right || isReserved(id) ? [] : [[id, { right, tries, drill: drill ?? { day: null, right: 0, at: row.updated_at } }]],
    ),
  );

/** Every mistake of the learner's papers, those put right for good too. */
export async function getMistakes(userId: string): Promise<Mistake[]> {
  const { data, error } = await rowsOf(userId).like("lesson_id", "x%").overrideTypes<Row[], { merge: false }>();
  if (error) throw databaseFault(error);
  return data.flatMap(mistakesIn);
}

/**
 * The learner's own order, so that the server knows which option stood where. Made with a secret: the browser has the code that shuffles and the
 * learner's seed of the lessons, so with those alone it could find the right option.
 */
const optionsFor = (userId: string, paper: string, { id, options }: Question) =>
  shuffled(options, createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update(`drill:${userId}:${paper}:${id}`).digest("hex"));

/** A question as the browser gets it: neither the right option nor why. */
export type DrillQuestion = {
  paper: string;
  step: string;
  /** "Mock exam 1, question 5" */
  from: string;
  question: string;
  options: string[];
} & ({ type: "listen"; script: Extract<Step, { type: "listen" }>["script"] } | { type: "read"; kind: string; text: string });

export const questionsOf = (userId: string, mistakes: Mistake[]): DrillQuestion[] =>
  mistakes.flatMap(({ paper: id, step: stepId, place }): DrillQuestion[] => {
    const paper = getPaper(id);
    const step = paper?.steps.find((step) => step.id === stepId);
    if (!paper || !isQuestion(step)) return [];
    const shown = { paper: id, step: stepId, from: `${paper.title}, question ${place + 1}`, question: step.question, options: optionsFor(userId, id, step) };
    return [step.type === "listen" ? { ...shown, type: "listen", script: step.script } : { ...shown, type: "read", kind: step.kind, text: step.text }];
  });

export type DrillAnswer = {
  right: boolean;
  /** Where the right option stands. */
  rightPosition: number;
  why: string;
  /** Right on enough days: it has left the list. */
  cleared: boolean;
};

/**
 * Marks one answer and keeps how it went. Only for a question that this learner got wrong: for any other one it would give away the answers of
 * a paper that is still to take. Sent twice, it counts once.
 */
export async function answerDrill(
  userId: string,
  { paper: paperId, step: stepId, position }: { paper: string; step: string; position: number },
  now = new Date(),
): Promise<DrillAnswer> {
  if (!(await hasPremium(userId, now))) throw new AttemptError("LOCKED");
  const step = getPaper(paperId)?.steps.find(({ id }) => id === stepId);
  if (!isQuestion(step)) throw new AttemptError("NOT_FOUND");
  const options = optionsFor(userId, paperId, step);
  if (position >= options.length) throw new AttemptError("INVALID");
  const right = options[position] === step.options[0];
  const mark = await keep(userId, paperId, stepId, right, now);
  return { right, rightPosition: options.indexOf(step.options[0]), why: step.why, cleared: mark.right >= TIMES_RIGHT };
}

const MOST_TRIES = 5;
/** Another tab may write the same row between reading and writing it. Then nothing is written, and it is read again. */
async function keep(userId: string, paper: string, step: string, right: boolean, now: Date): Promise<DrillMark> {
  for (let i = 0; i < MOST_TRIES; i++) {
    const row = await rowOf(userId, paper);
    const answer = row && lastOf(row)[step];
    if (!row || !answer || answer.right) throw new AttemptError("NOT_FOUND");
    const before = markOf(answer);
    const mark = markAfter(before, right, siteDay(now));
    if (mark === before) return mark;
    const wrong = wrongOf(row);
    wrong[step] = { ...wrong[step], drill: { ...wrong[step].drill!, ...mark } };
    // In a paper that has ended, what was kept from the sitting before is no longer read.
    if (await change(userId, row, now, { answers: { ...row.answers, ...(row.run_marked !== null ? wrong : { [BEFORE]: wrong }) } })) return mark;
  }
  throw new ServerFault("BUSY");
}

/**
 * Starts the run after `run` of a listening or reading paper, as `restart_lesson` does, in one write that also keeps its mistakes. A sitting that
 * was given up keeps those of the one before. Nothing happens when that run isn't the current one any more.
 */
export async function restartPaper(userId: string, paper: string, run: number, now: Date): Promise<void> {
  for (let i = 0; i < MOST_TRIES; i++) {
    const row = await rowOf(userId, paper);
    if (row?.run !== run) return;
    const wrong = wrongOf(row);
    const answers = Object.keys(wrong).length ? { [BEFORE]: wrong } : {};
    if (await change(userId, row, now, { run: run + 1, step: 0, answers, run_first_right: null, run_marked: null })) return;
  }
  throw new ServerFault("BUSY");
}
