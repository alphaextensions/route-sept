import type { ExtraTime } from "@/lib/exam/extra-time";
import type { Score } from "@/lib/exam/evidence";
import type { Level, Paper, SetKind } from "@/lib/exam/types";

/** What the browser sees. Every option position is 0 to 3 as displayed, never the original index. */
export type AttemptQuestion = {
  id: string;
  audio: string;
  /** What there is to read. Null for a listening question. */
  text: string | null;
  question: string;
  options: string[];
  heard: boolean;
  position: number | null;
  /** The revision of the saved answer, 0 when there is none. The next change sends a higher one. */
  rev: number;
};
export type AttemptView = {
  status: "running";
  id: string;
  paper: Paper;
  setKind: SetKind;
  deadlineAt: string;
  serverNow: string;
  currentIndex: number;
  questions: AttemptQuestion[];
};
/** A test without a result. `waiting`: its time is up, but answers may still arrive. `failed`: it couldn't be scored. */
export type UnfinishedAttempt = {
  id: string;
  startedAt: string;
  deadlineAt: string;
  /** From then on no more answers are taken, and it is scored with the saved ones. */
  scoredAfter: string;
  state: "running" | "waiting" | "failed";
};
/**
 * `position` null clears the answer. `rev` goes up each time the answer to that question changes, and the
 * highest wins. `answeredAt` only decides whether the answer was made in time.
 */
export type AnswerInput = { itemId: string; position: 0 | 1 | 2 | 3 | null; answeredAt: string; rev: number };
export type AttemptResult = Score & {
  status: "finished";
  id: string;
  paper: Paper;
  setKind: SetKind;
  finishedAt: string;
  /** Null for a short or level test, which is too short to estimate a score out of 699. */
  points: number | null;
  /** Null for a level test, which gives only a rough band, and when `noLevel` says why there is none. */
  nclc: number | null;
  /** What the learner had on top of the exam's time. */
  extraTime: ExtraTime;
  review: {
    id: string;
    level: Level;
    audio: string;
    text: string | null;
    question: string;
    options: string[];
    chosen: number | null;
    right: number;
    why: string;
    script: string;
    /** The learner had the text in place of the recording. */
    asText: boolean;
  }[];
};
/** A result in the learner's list, which has no level tests. */
export type AttemptSummary = Omit<AttemptResult, "review" | "extraTime">;
