import type { Speech } from "@/lib/exam/speech";

/** The parts of the test, in order. */
export const PARTS = ["listening", "reading", "writing", "speaking"] as const;
export type Part = (typeof PARTS)[number];
/** The most characters that the text of the writing part can have. The database allows no more either. */
export const WRITING_MAX_LENGTH = 9_000;
/** The unfinished text. `rev` goes up with every change, on whichever device; 0 before the first. */
export type Draft = { text: string; rev: number };
/** `saved`: the server has this text. If not, it has another one, with a revision as high or higher. `rev`: the stored one. */
export type DraftSaved = { saved: boolean; rev: number };
/** How long the learner may speak for each question. */
export const SPEAKING_SECONDS = { i3: 45, t1: 90 } as const;
/** The most long pauses that an answer is said to have. More than 90 seconds have room for. */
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
  /** `right` is null until that part is finished. */
  listening: { attemptId: string; right: number | null };
  reading: { attemptId: string; right: number | null };
  /** The submitted text. */
  writing: { text: string } | null;
  speaking: SpeakingInput | null;
};
