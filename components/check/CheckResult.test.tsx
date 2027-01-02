import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { Check } from "@/lib/checks/types";
import { noLevel, type Score } from "@/lib/exam/evidence";
import { CheckResult } from "./CheckResult";
import { CheckSummary } from "./CheckSummary";

const task = { minWords: 60, maxWords: 120 } as Parameters<typeof CheckSummary>[0]["task"];
const score = (correct: number, answered: number, asText = 0): Score => ({ correct, answered, total: 6, asText });
const right = (it: Score) => (noLevel(it) ? null : it.correct);
/** The page's text, without its tags. */
function page(listening: Score, reading: Score): string {
  const check: Check = {
    id: "c1", startedAt: "2026-03-01T10:00:00.000Z", finishedAt: "2026-03-01T10:30:00.000Z", current: null, running: false, outOfTime: false,
    listening: { attemptId: "a1", right: right(listening) }, reading: { attemptId: "a2", right: right(reading) },
    scores: { listening, reading }, writing: null, speaking: { skipped: true },
  };
  const modules = [{ id: "m1", title: "One", skill: "listening" }, { id: "m2", title: "Two", skill: "reading" }] as Parameters<typeof CheckResult>[0]["modules"];
  return renderToStaticMarkup(<CheckResult check={check} task={task} modules={modules} begin={async () => {}} />).replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
}

test.each([0, 2])("%i of 6 answered: the score and the count show, but no level and no skill to begin with", (answered) => {
  const text = page(score(0, answered), score(5, 6));
  expect(text).toContain("Listening|Too few answers for a level|0 of 6 right|");
  expect(text).toContain(`You answered ${answered} of 6 questions.`);
  expect(text).not.toContain("Below NCLC 5");
  expect(text).toContain("Rough level: About NCLC 7 or above");
  expect(text).not.toMatch(/was the lower|came out level|closer look at your listening/);
  expect(text).toContain("This test can’t say which");
  expect(text).toContain("For a level in both, answer at least half of the questions in each part next time.");
  expect(text).not.toContain("recordings play");
});

test.each([[1, 3, "Below NCLC 5"], [0, 6, "Below NCLC 5"], [6, 6, "About NCLC 7 or above"]])("%i right of %i answered: %s", (correct, answered, level) => {
  const text = page(score(correct, answered), score(4, 6));
  expect(text).toContain(`Listening|Rough level: ${level}|${correct} of 6 right|`);
  expect(text).toContain("An estimate, not an official result.");
  expect(text).toMatch(/was the lower/);
});

test.each([1, 6])("%i recordings read as text: practice with text, no listening level or advice", (asText) => {
  const text = page(score(6, 6, asText), score(4, 6));
  expect(text).toContain("Listening|Practice with text|6 of 6 right|");
  expect(text).toContain(`${asText} of the 6 recordings didn’t play`);
  expect(text).toContain("If the recordings play next time, taking the initial test again can show a listening level.");
  expect(text).not.toMatch(/hear every recording|answer at least half/);
  expect(text).toContain("Rough level: About NCLC 5 to 6");
  expect(text).not.toMatch(/was the lower|closer look at your listening/);
});
