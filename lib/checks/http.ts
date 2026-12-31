import "server-only";
import { z } from "zod";
import { withExtra } from "@/lib/exam/extra-time";
import { isStorable } from "@/lib/storable";
import { MAX_PAUSES, SPEAKING_SECONDS, WRITING_MAX_LENGTH } from "./types";

const body = z.string().max(WRITING_MAX_LENGTH).refine(isStorable);

const MAX_REV = 1_000_000;

/** The learner's text, as a draft or to be submitted. */
export const draftSchema = z.strictObject({
  body,
  rev: z.int().min(1).max(MAX_REV),
  base: z.int().min(0).max(MAX_REV),
  writer: z.uuid(),
});
export const writingSchema = z.strictObject({ body });

/** Up to the most extra time that a learner can have. */
const speech = (maxSeconds: number) =>
  z.strictObject({ seconds: z.int().min(1).max(withExtra(maxSeconds, 50)), pauses: z.int().min(0).max(MAX_PAUSES) }).nullable();

/** Only numbers: a recording has no way in. */
export const speakingSchema = z.discriminatedUnion("skipped", [
  z.strictObject({ skipped: z.literal(true) }),
  z.strictObject({ skipped: z.literal(false), i3: speech(SPEAKING_SECONDS.i3), t1: speech(SPEAKING_SECONDS.t1) }),
]);
