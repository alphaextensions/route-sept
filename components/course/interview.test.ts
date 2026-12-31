import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createInterview, readingSeconds, type InterviewState } from "./interview";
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
