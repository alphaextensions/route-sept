import "server-only";
import { z } from "zod";
import { WRITING_MAX_LENGTH } from "./types";

/** The learner's text, as a draft or to be submitted. */
export const writingSchema = z.strictObject({ body: z.string().max(WRITING_MAX_LENGTH) });
