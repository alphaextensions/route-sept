import { readObject, type LearnerStorage } from "@/components/test-runner/learner-storage";
import type { Answers, Progress, StepInput } from "@/lib/course/progress";
import { lessonKey } from "./outbox";

/** Goes up with every answer, and when a wrong one is put right or a skipped task is done. */
const weight = (answers: Answers) => Object.values(answers).reduce((sum, { right }) => sum + (right ? 2 : 1), 0);

/** How far the learner is in each lesson they have begun, by lesson, as the server had it when it made the page. */
export type Shown = Record<string, { run: number; step: number; done: boolean; answers: number }>;
export const shownOf = (progress: Map<string, Progress>): Shown =>
  Object.fromEntries(
    [...progress].map(([id, { run, step, runMarked, answers }]) => [id, { run, step, done: runMarked !== null, answers: weight(answers) }]),
  );

/**
 * Whether the server has taken more from this device than the page shows. So it is when the last save of a lesson ends while the
 * learner is on the way here: the page was made before it, and nothing is left to send. What is still unsent doesn't count,
 * because the page is made again once that is sent.
 */
export function isBehind(storage: LearnerStorage, shown: Shown): boolean {
  const prefix = lessonKey("");
  return storage.keys().some((key) => {
    if (!key.startsWith(prefix)) return false;
    const { run = 1, step = 0, done = false, answers = {}, unsaved } = readObject(storage, key) as Partial<StepInput & { unsaved: boolean }>;
    if (unsaved) return false;
    const page = shown[key.slice(prefix.length)] ?? { run: 1, step: 0, done: false, answers: 0 };
    if (run !== page.run) return run > page.run;
    return step > page.step || (done && !page.done) || weight(answers) > page.answers;
  });
}
