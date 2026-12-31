import type { Speech } from "@/lib/exam/speech";

/** The parts of the test, in order. */
export const PARTS = ["listening", "reading", "writing", "speaking"] as const;
export type Part = (typeof PARTS)[number];
/** The most characters that the text of the writing part can have. The database allows no more either. */
export const WRITING_MAX_LENGTH = 9_000;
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
  /** `right` is null until that part is finished. */
  listening: { attemptId: string; right: number | null };
  reading: { attemptId: string; right: number | null };
  /** The submitted text. */
  writing: { text: string } | null;
  speaking: SpeakingInput | null;
};
