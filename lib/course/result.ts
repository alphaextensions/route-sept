import type { Answers } from "./progress";

/** Marked steps right first time, of all marked steps. */
export type Result = { firstRight: number; marked: number };

/** A checkpoint is passed at 70% right first time. In whole numbers, as 0.7 isn't exact. */
export const passed = ({ firstRight, marked }: Result) => firstRight * 10 >= marked * 7;
export const neededToPass = (marked: number) => Math.ceil((marked * 7) / 10);

export const isFirstTime = (answers: Answers, id: string) => !!answers[id]?.right && answers[id].tries === 1;
export const rightFirstTime = (markedIds: string[], answers: Answers): Result => ({
  firstRight: markedIds.filter((id) => isFirstTime(answers, id)).length,
  marked: markedIds.length,
});

export const betterResult = (one: Result | null, two: Result) =>
  one && one.firstRight * two.marked >= two.firstRight * one.marked ? one : two;
