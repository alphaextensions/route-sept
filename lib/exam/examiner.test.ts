import { expect, test } from "vitest";
import { cueAt, interviewCues, replyTo, scriptIntro, scriptPlace, SPARE_REPLIES, type ExaminerScript } from "./examiner";

const cues = [{ at: 50, text: "Un ?" }, { at: 110, text: "Deux ?" }, { at: 170, text: "Trois ?" }];

test("a cue comes at its second, not before", () => {
  expect(cueAt(cues, 0)).toBe(-1);
  expect(cueAt(cues, 49.9)).toBe(-1);
  expect(cueAt(cues, 50)).toBe(0);
  expect(cueAt(cues, 109)).toBe(0);
  expect(cueAt(cues, 270)).toBe(2);
});

test("after a gap only the latest cue counts", () => {
  expect(cueAt(cues, 180)).toBe(2);
});

test("the questions of an interview share the whole clock, in proportion to their seconds", () => {
  const ask = (...seconds: number[]) => seconds.map((seconds, i) => ({ text: `${i} ?`, seconds }));
  expect(interviewCues(ask(19, 19, 19, 19, 19), 120).map(({ at }) => at)).toEqual([0, 24, 48, 72, 96]);
  expect(interviewCues(ask(10, 30), 120)).toEqual([{ at: 0, text: "0 ?" }, { at: 30, text: "1 ?" }]);
  // With 50% more time, every moment comes 50% later.
  expect(interviewCues(ask(29, 29, 29, 29, 29), 180).map(({ at }) => at)).toEqual([0, 36, 72, 108, 144]);
});

test("replies come in order, then short ones that fit anything", () => {
  const replies = ["Oui.", "Non."];
  expect([0, 1].map((i) => replyTo(replies, i))).toEqual(replies);
  expect([2, 3, 4, 5].map((i) => replyTo(replies, i))).toEqual([...SPARE_REPLIES, SPARE_REPLIES[0]]);
});

test("the page says how each kind of examiner works", () => {
  const cutsIn: ExaminerScript = { kind: "interruptions", cues };
  expect(scriptIntro(cutsIn)).toContain("cuts in 3 times");
  expect(scriptPlace(cutsIn, 1)).toBe("The examiner cuts in: question 2 of 3");
  expect(scriptIntro({ kind: "questions", cues })).toContain("asks 3 questions");
  expect(scriptPlace({ kind: "questions", cues }, 0)).toBe("Question 1 of 3");
  expect(scriptIntro({ kind: "replies", replies: ["Oui."] })).toContain("I’ve asked my question");
});
