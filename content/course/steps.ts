// What the browser may use of the course format. It has no Zod: `schema.ts` has, and is for the server and scripts.
import type { Step } from "./schema.ts";

export type { LessonFile, Step } from "./schema.ts";

const marked = new Set<Step["type"]>(["choice", "gap", "order", "match", "dictation", "listen", "read"]);
/** Steps with a right and a wrong answer. In a checkpoint each has `lesson`, the id of the lesson it tests. */
export type MarkedStep = Exclude<Step, { type: "explain" | "tip" | "write" | "speak" }>;
export const isMarked = (step: Step): step is MarkedStep => marked.has(step.type);
