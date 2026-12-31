import "server-only";
import { z } from "zod";
import { WRITING_MAX_LENGTH } from "./types";

const body = z.string().max(WRITING_MAX_LENGTH);

/** The learner's text, as a draft or to be submitted. */
export const draftSchema = z.strictObject({ body, rev: z.int().min(1).max(1_000_000) });
export const writingSchema = z.strictObject({ body });
