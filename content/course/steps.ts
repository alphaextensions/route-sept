// What the browser may use of the course format. It has no Zod: `schema.ts` has, and is for the server and scripts.
import type { Step } from "./schema.ts";

export type { LessonFile, PaperFile, Step } from "./schema.ts";

const marked = new Set<Step["type"]>(["choice", "gap", "order", "match", "dictation", "listen", "read"]);
/** Steps with a right and a wrong answer. In a checkpoint each has `lesson`, the id of the lesson it tests. */
export type MarkedStep = Exclude<Step, { type: "explain" | "tip" | "write" | "speak" }>;
export const isMarked = (step: Step): step is MarkedStep => marked.has(step.type);
/** Writing and speaking tasks: done or skipped, never right or wrong. */
export const isTask = (step: Step): step is Extract<Step, { type: "write" | "speak" }> => step.type === "write" || step.type === "speak";

/** The four papers of a mock exam, in the order of the exam. `minutes` is for the whole paper, except in speaking, where each task has its own time. */
export const PAPERS = {
  listening: { minutes: 35, steps: 39 },
  reading: { minutes: 60, steps: 39 },
  writing: { minutes: 60, steps: 3 },
  speaking: { minutes: 12, steps: 3 },
} as const;
export type PaperSkill = keyof typeof PAPERS;
export const paperSkills = Object.keys(PAPERS) as PaperSkill[];
