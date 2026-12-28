import type { Paper, SetKind } from "@/lib/exam/types";

/** What the browser sees. Every option position is 0 to 3 as displayed, never the original index. */
export type AttemptQuestion = {
  id: string;
  audio: string;
  question: string;
  options: string[];
  heard: boolean;
  position: number | null;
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
/** position null clears the answer. */
export type AnswerInput = { itemId: string; position: 0 | 1 | 2 | 3 | null; answeredAt: string };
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
    question: string;
    options: string[];
    chosen: number | null;
    right: number;
    why: string;
    script: string;
  }[];
};
