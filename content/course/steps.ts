// What the browser may use of the course format. It has no Zod: `schema.ts` has, and is for the server and scripts.
import type { Step } from "./schema.ts";

export type { LessonFile, Step } from "./schema.ts";

const marked = new Set<Step["type"]>(["choice", "gap", "order", "match", "dictation", "listen", "read"]);
/** Steps with a right and a wrong answer. */
export const isMarked = (step: Step) => marked.has(step.type);
