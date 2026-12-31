import "server-only";
import { course } from "./content";

/** The last module prepares the exam itself, so it stays in every plan, as the mock exams do. */
export const lastModule = course.modules.at(-1)!.id;
/** Of these, the modules that a learner may leave out: in the course, and not the last one. */
export const mayLeaveOut = (ids: string[]): string[] => course.modules.filter(({ id }) => id !== lastModule && ids.includes(id)).map(({ id }) => id);
