import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createInterview, interviewWords, readingSeconds, timeText, totalSeconds, type InterviewState } from "./interview";
import type { Outcome } from "./speak-text";

const questions = [{ text: "Où habitez-vous ?", seconds: 15 }, { text: "Que faites-vous dans la vie ?", seconds: 20 }];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function begin(outcome: Outcome) {
  const states: InterviewState[] = [];
  const asked: string[] = [];
  const onEnd = vi.fn();
  const interview = createInterview({
    questions, onEnd, onChange: (state) => states.push(state),
    // Two seconds to say anything.
    ask: (text) => new Promise((resolve) => {
      asked.push(text);
      setTimeout(() => resolve(outcome), 2_000);
    }),
  });
  interview.start();
  return { states, asked, onEnd, interview, now: () => states.at(-1)! };
}

test("each question is asked, then has its own time, and the time for asking is not taken from it", async () => {
  const { asked, onEnd, now } = begin("ended");
  expect(asked).toEqual([questions[0].text]);
  expect(now()).toEqual({ index: 0, until: null, silent: false });
  await vi.advanceTimersByTimeAsync(2_000);
  expect(now()).toEqual({ index: 0, until: performance.now() + 15_000, silent: false });
  await vi.advanceTimersByTimeAsync(14_900);
  expect(asked).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(100);
  expect(asked).toEqual(questions.map(({ text }) => text));
  await vi.advanceTimersByTimeAsync(2_000 + 19_900);
  expect(onEnd).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(100);
  expect(onEnd).toHaveBeenCalledOnce();
});

test("without a voice every question still has time to be read, and the same time to answer", async () => {
  const { asked, onEnd, now } = begin("failed");
  await vi.advanceTimersByTimeAsync(2_000);
  expect(now()).toEqual({ index: 0, until: null, silent: true });
  await vi.advanceTimersByTimeAsync(readingSeconds(questions[0].text) * 1000);
  expect(now().until).toBe(performance.now() + 15_000);
  await vi.advanceTimersByTimeAsync(15_000);
  // The voice isn't tried again: every question would wait for it.
  expect(asked).toHaveLength(1);
  expect(now()).toEqual({ index: 1, until: null, silent: true });
  await vi.advanceTimersByTimeAsync((readingSeconds(questions[1].text) + 20) * 1000);
  expect(onEnd).toHaveBeenCalledOnce();
});

test("stopped, it asks nothing more and doesn't end", async () => {
  const { asked, onEnd, interview } = begin("ended");
  await vi.advanceTimersByTimeAsync(5_000);
  interview.stop();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(asked).toHaveLength(1);
  expect(onEnd).not.toHaveBeenCalled();
});

test("in tasks 1 and 3 the examiner asks; in task 2 the learner does, and hears replies", () => {
  const asks = interviewWords(questions, false);
  expect(asks.intro).toMatch(/^The examiner asks 2 questions, one after the other\. After each one you have 15 to 20 seconds to answer\./);
  expect([asks.place(0), asks.end]).toEqual(["Question 1 of 2", "That was the last question. "]);
  const replies = interviewWords(questions, true);
  expect(replies.intro).toMatch(/^You ask the questions, and the examiner replies 2 times\. After each reply you have 15 to 20 seconds to react and ask your next question\./);
  expect([replies.place(1), replies.listen, replies.end]).toEqual(["Reply 2 of 2", "Listen to the reply", "That was the last reply. "]);
  expect(JSON.stringify([replies.intro, replies.place(0), replies.read])).not.toMatch(/asks|Question/);
});

test("the total counts the examiner's own time on top of the time to answer", () => {
  const eight = Array.from({ length: 8 }, () => ({ text: "La plupart des rencontres ont lieu dans nos bureaux, au centre-ville.", seconds: 25 }));
  expect(totalSeconds(eight)).toBe(240); // 200 to answer
  expect(interviewWords(eight, true).intro).toContain("It takes about 4 minutes in all");
});

test("times are said as the exam says them", () => {
  expect([20, 90, 100, 113, 120, 330].map(timeText)).toEqual(["20 seconds", "90 seconds", "1 minute 40", "1 minute 53", "2 minutes", "5 minutes 30"]);
});
