import type { Score } from "@/lib/exam/evidence";
import type { Speech } from "@/lib/exam/speech";

/** The parts of the test, in order. */
export const PARTS = ["listening", "reading", "writing", "speaking"] as const;
export type Part = (typeof PARTS)[number];
/** The most characters that the text of the writing part can have. The database allows no more either. */
export const WRITING_MAX_LENGTH = 9_000;
/**
 * The unfinished text, as the server has it. `rev` goes up with every change, on whichever device; 0 before the first.
 * `writer`: the device it came from; null when that isn't known.
 */
export type Draft = { text: string; rev: number; writer: string | null };
/** A changed text from the device `writer`. `base`: the revision of the last text from the server that this device has seen. */
export type DraftInput = { body: string; rev: number; base: number; writer: string };
/** What the exam gives for the writing task. Only shown: the text can be finished later. */
export const WRITING_MINUTES = 8;
/** How long the learner may speak for each question. */
export const SPEAKING_SECONDS = { i3: 45, t1: 90 } as const;
/** The most long pauses that an answer is said to have. More than 90 seconds have room for, and 135 with extra time hold hardly more. */
export const MAX_PAUSES = 30;
/** What the browser measured for each question, never the recording. Null: not measured. */
export type SpeakingInput = { skipped: true } | { skipped: false; i3: Speech | null; t1: Speech | null };
/** One initial test across four skills. */
export type Check = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  /** The next part to do; null when finished. */
  current: Part | null;
  /** Whether the current part's clock has started. Only listening and reading have one here. */
  running: boolean;
  /** That clock has run out, but the part hasn't been closed yet. */
  outOfTime: boolean;
  /**
   * `right` is for comparing the two skills: null until that part is finished, and for good when its score says nothing
   * about the level (`noLevel`). What was scored all the same is in `scores`.
   */
  listening: { attemptId: string; right: number | null };
  reading: { attemptId: string; right: number | null };
  /** Null until that part is finished. */
  scores: { listening: Score | null; reading: Score | null };
  /** The submitted text. Null before that, and when it was deleted later. */
  writing: { text: string } | null;
  speaking: SpeakingInput | null;
};
