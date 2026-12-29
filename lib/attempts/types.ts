import type { Level, Paper, SetKind } from "@/lib/exam/types";

/** What the browser sees. Every option position is 0 to 3 as displayed, never the original index. */
export type AttemptQuestion = {
  id: string;
  audio: string;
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
export type AttemptResult = {
  status: "finished";
  id: string;
  paper: Paper;
  setKind: SetKind;
  finishedAt: string;
  correct: number;
  total: number;
  /** Null for a short test, which is too short to estimate a score out of 699. */
  points: number | null;
  nclc: number;
  review: {
    id: string;
    level: Level;
    audio: string;
    question: string;
    options: string[];
    chosen: number | null;
    right: number;
    why: string;
    script: string;
  }[];
};
