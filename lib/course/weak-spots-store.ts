import "server-only";
import { databaseFault } from "@/lib/attempts/database";
import { AttemptError, ServerFault } from "@/lib/attempts/errors";
import type { Step } from "@/content/course/steps";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteDay } from "@/lib/site-time";
import { hasPremium } from "./access";
import { shuffled } from "./answers";
import { getPaper } from "./content";
import { byThird } from "./mocks";
import { learnerSeed } from "./seed";
import { kindOf, markAfter, TIMES_RIGHT, type DrillMark, type Mistake } from "./weak-spots";

// A mistake is a wrong answer in the last finished sitting of a paper, so it needs no table of its own: how it went in the drills stands
// beside it, in the same row. `save_lesson` changes nothing in a paper that has ended, and `restart_lesson` empties its answers.
// A question without an answer is no mistake: the learner may never have seen it.

/** `at`: when the paper ended. Kept here from the first drill on, as the row's own time moves then. */
type Stored = { right: boolean; tries: number; drill?: { day: string | null; right: number; at: string } };
type Row = { lesson_id: string; run: number; answers: Record<string, Stored>; updated_at: string };
type Question = Extract<Step, { type: "listen" | "read" }>;

const markOf = ({ drill }: Stored): DrillMark | null => (drill?.day ? { day: drill.day, right: drill.right } : null);
const isQuestion = (step: Step | undefined): step is Question => step?.type === "listen" || step?.type === "read";

function mistakesIn({ lesson_id, answers, updated_at }: Row): Mistake[] {
  const paper = getPaper(lesson_id);
  if (!paper || (paper.skill !== "listening" && paper.skill !== "reading")) return [];
  const { steps, skill } = paper;
  const thirds = byThird(steps, {});
  return steps.flatMap((step, place) => {
    const answer = answers[step.id];
    if (!isQuestion(step) || !answer || answer.right) return [];
    const third = thirds.findIndex(({ last }) => place < last) as Mistake["third"];
    return [{ paper: paper.id, step: step.id, place, skill, third, kind: kindOf(step), at: answer.drill?.at ?? updated_at, mark: markOf(answer) }];
  });
}

const finished = (userId: string) =>
  createAdminClient().from("lesson_progress").select("lesson_id, run, answers, updated_at").eq("user_id", userId).not("run_marked", "is", null);

/** Every mistake of the learner's papers, those put right for good too. */
export async function getMistakes(userId: string): Promise<Mistake[]> {
  const { data, error } = await finished(userId).like("lesson_id", "x%").overrideTypes<Row[], { merge: false }>();
  if (error) throw databaseFault(error);
  return data.flatMap(mistakesIn);
}

/** The learner's own order, so that the server knows which option stood where. */
const optionsFor = (userId: string, paper: string, { id, options }: Question) => shuffled(options, `${learnerSeed(userId)} drill ${paper} ${id}`);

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
    const { data: row, error } = await finished(userId).eq("lesson_id", paper).maybeSingle<Row>();
    if (error) throw databaseFault(error);
    const answer = row?.answers[step];
    if (!row || !answer || answer.right) throw new AttemptError("NOT_FOUND");
    const before = markOf(answer);
    const mark = markAfter(before, right, siteDay(now));
    if (mark === before) return mark;
    const answers = Object.fromEntries(
      Object.entries(row.answers).map(([id, own]) => {
        if (own.right) return [id, own];
        const { at, ...drill } = own.drill ?? { day: null, right: 0, at: row.updated_at };
        return [id, { ...own, drill: { ...(id === step ? mark : drill), at } }];
      }),
    );
    const { data, error: fault } = await createAdminClient()
      .from("lesson_progress")
      .update({ answers, updated_at: new Date(Math.max(now.getTime(), Date.parse(row.updated_at) + 1)).toISOString() })
      .eq("user_id", userId)
      .eq("lesson_id", paper)
      .eq("run", row.run)
      .eq("updated_at", row.updated_at)
      .select("lesson_id");
    if (fault) throw databaseFault(fault);
    if (data.length) return mark;
  }
  throw new ServerFault("BUSY");
}
