import "server-only";
import { z } from "zod";
import { MAX_TRIES, NOTE_MAX_LENGTH } from "./limits";
import { daysBetween } from "./review";

const stepId = z.string().regex(/^[a-z0-9-]{1,40}$/);
const run = z.int().min(1).max(1_000_000);

/** The learner's own day. Somewhere it is already tomorrow or still yesterday; anything further off is a wrong clock. */
const today = z.iso.date().refine((day) => Math.abs(daysBetween(new Date().toISOString().slice(0, 10), day)) <= 1);

export const progressSchema = z.strictObject({
  run,
  step: z.int().min(0).max(1_000),
  answers: z.record(stepId, z.strictObject({ right: z.boolean(), tries: z.int().min(1).max(MAX_TRIES) })),
  done: z.boolean(),
  today,
});
export const restartSchema = z.strictObject({ run });
/** The text itself is checked as a draft: see `draftSchema`. */
export const workStepSchema = stepId;
export const reportSchema = z.strictObject({ stepId, note: z.string().trim().max(NOTE_MAX_LENGTH) });
/** `due`: the day the phrase was due when the learner answered. */
export const cardAnswerSchema = z.strictObject({ remembered: z.boolean(), due: z.iso.date(), today });
/** The md5 of the French text: see `save_lesson` in the database. */
export const cardIdSchema = z.string().regex(/^[0-9a-f]{32}$/);
